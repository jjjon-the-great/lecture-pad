"""Native Lecturepad window. The web server remains independently runnable."""
from __future__ import annotations

import argparse
import errno
import hashlib
import os
import sys
import tempfile
import threading
from pathlib import Path

from PySide6.QtCore import QStandardPaths, QTimer, QUrl, Qt
from PySide6.QtGui import QDesktopServices, QIcon
from PySide6.QtNetwork import QLocalServer, QLocalSocket
from PySide6.QtWebEngineCore import QWebEnginePage, QWebEngineProfile, QWebEngineUrlRequestInterceptor
from PySide6.QtWebEngineWidgets import QWebEngineView
from PySide6.QtWidgets import QApplication, QFileDialog, QMainWindow, QMessageBox

NAME = "Lecturepad"
DESKTOP_ID = "io.github.jjjon_the_great.lecturepad"
ASSETS = Path(__file__).resolve().parent
HOST = "127.0.0.1"


class Page(QWebEnginePage):
    def __init__(self, profile, view, port):
        super().__init__(profile, view)
        self.port = port
        self.newWindowRequested.connect(lambda request: self.external(request.requestedUrl()))

    @staticmethod
    def external(url):
        if url.scheme() in {"https", "http", "mailto"}:
            QDesktopServices.openUrl(url)

    def acceptNavigationRequest(self, url, kind, is_main_frame):
        if not is_main_frame or (url.scheme() == "http" and url.host() == HOST and url.port() == self.port):
            return True
        if kind == QWebEnginePage.NavigationType.NavigationTypeLinkClicked:
            self.external(url)
        return False


class LocalRequests(QWebEngineUrlRequestInterceptor):
    """Keep the installer smoke test offline even if a CDN is unavailable."""

    def interceptRequest(self, info):
        url = info.requestUrl()
        if url.scheme() in {"http", "https"} and url.host() != HOST:
            info.block(True)


def download(window, request):
    filename = Path(request.suggestedFileName()).name
    folder = QStandardPaths.writableLocation(QStandardPaths.StandardLocation.DownloadLocation)
    path, _ = QFileDialog.getSaveFileName(window, "Save file", str(Path(folder) / filename))
    if path:
        request.setDownloadDirectory(str(Path(path).parent))
        request.setDownloadFileName(Path(path).name)
        request.accept()
    else:
        request.cancel()


def single_instance(window, profile_path):
    # Let a second click on the launcher raise the existing window.
    name = "lecturepad-" + hashlib.sha256(os.fsencode(profile_path)).hexdigest()[:24]
    client = QLocalSocket()
    client.connectToServer(name)
    if client.waitForConnected(500):
        client.disconnectFromServer()
        return None
    listener = QLocalServer(window)
    listener.setSocketOptions(QLocalServer.SocketOption.UserAccessOption)
    if not listener.listen(name):
        if client.error() != QLocalSocket.LocalSocketError.ConnectionRefusedError:
            raise RuntimeError(listener.errorString())
        QLocalServer.removeServer(name)  # Stale Unix socket after a crash.
        if not listener.listen(name):
            raise RuntimeError(listener.errorString())

    def activate():
        connection = listener.nextPendingConnection()
        if connection:
            connection.deleteLater()
        if window.isMinimized():
            window.showNormal()
        window.raise_()
        window.activateWindow()

    listener.newConnection.connect(activate)
    return listener


def start_server(data, test):
    os.environ["LECTUREPAD_DATA_DIR"] = str(data)
    import server  # Resolve paths only after selecting the user's data directory.

    try:
        httpd = server.create_server(HOST, 0 if test else 8765)
    except OSError as exc:
        if exc.errno != errno.EADDRINUSE:
            raise
        # A separate browser session may already own 8765. Never attach an
        # installed app to an unknown process or take over the other server.
        httpd = server.create_server(HOST, 0)
    threading.Thread(target=httpd.serve_forever, daemon=True).start()
    return httpd


def run(app, args, root):
    window = QMainWindow()
    window.setWindowTitle(NAME)
    window.setWindowIcon(app.windowIcon())
    window.resize(1280, 840)
    profile_path = root / (f"connected-{args.connect_port}" if args.connect_port else "browser")
    if not args.self_test and single_instance(window, profile_path) is None:
        return 0
    httpd = None
    if args.connect_port:
        port = args.connect_port
    else:
        data = root / "data" if args.self_test else Path(os.environ.get("LECTUREPAD_DATA_DIR") or root / "data")
        httpd = start_server(data.expanduser().resolve(), args.self_test)
        port = httpd.server_port

    profile = QWebEngineProfile("lecturepad", app)
    profile.setPersistentStoragePath(str(profile_path))
    profile.setCachePath(str(profile_path / "cache"))
    profile.downloadRequested.connect(lambda request: download(window, request))
    view = QWebEngineView(window)
    page = Page(profile, view, port)
    view.setPage(page)
    window.setCentralWidget(view)
    if args.self_test:
        interceptor = LocalRequests(profile)
        profile.setUrlRequestInterceptor(interceptor)
        if window.windowIcon().isNull() or window.windowTitle() != NAME:
            raise RuntimeError("Missing desktop identity")

        def loaded(ok):
            if not ok:
                app.exit(2)
                return
            page.runJavaScript(
                "document.querySelectorAll('#examples .lesson').length === 3 && "
                "document.querySelectorAll('#themeGrid .theme-option').length >= 8",
                lambda valid: app.exit(0 if valid else 3),
            )

        view.loadFinished.connect(loaded)
        QTimer.singleShot(30000, lambda: app.exit(4))

    view.load(QUrl(f"http://{HOST}:{port}/"))
    if not args.self_test:
        window.show()
    try:
        return app.exec()
    finally:
        window.close()
        if httpd:
            httpd.shutdown()
            httpd.server_close()


def main():
    parser = argparse.ArgumentParser(description=NAME)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--self-test", action="store_true", help="Check the packaged window, assets and server in a temporary profile")
    mode.add_argument("--connect-port", type=int, help="Connect to a local source checkout's running server")
    args = parser.parse_args()
    if args.connect_port is not None and not 1 <= args.connect_port <= 65535:
        parser.error("Invalid port")
    if sys.platform == "win32":
        import ctypes
        ctypes.windll.shell32.SetCurrentProcessExplicitAppUserModelID("Lecturepad.Desktop")
    if sys.platform == "darwin":
        # Finder starts apps with a minimal PATH, missing most agent CLIs.
        os.environ["PATH"] = os.pathsep.join([os.environ.get("PATH", ""), "/opt/homebrew/bin",
                                            "/usr/local/bin", str(Path.home() / ".local/bin")])
    app = QApplication([NAME])
    app.setApplicationName(NAME)
    app.setApplicationDisplayName(NAME)
    app.setDesktopFileName(DESKTOP_ID)
    app.setWindowIcon(QIcon(str(ASSETS / "static/lecturepad.png")))
    if args.self_test:
        with tempfile.TemporaryDirectory(prefix="lecturepad-test-", ignore_cleanup_errors=True) as tmp:
            return run(app, args, Path(tmp))
    root = Path(QStandardPaths.writableLocation(QStandardPaths.StandardLocation.AppLocalDataLocation))
    try:
        return run(app, args, root)
    except (OSError, RuntimeError) as exc:
        QMessageBox.critical(None, NAME, f"Could not start Lecturepad.\n\n{exc}")
        return 1


if __name__ == "__main__":
    sys.exit(main())
