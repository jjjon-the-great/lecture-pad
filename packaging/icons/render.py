"""Export the existing book mark at native taskbar, Dock and Start menu sizes."""
from pathlib import Path
from struct import pack

from PySide6.QtCore import QBuffer, QIODevice, QRectF, Qt
from PySide6.QtGui import QColor, QImage, QPainter
from PySide6.QtSvg import QSvgRenderer

HERE = Path(__file__).resolve().parent
STATIC = HERE.parents[1] / "static"
mark = QSvgRenderer(str(STATIC / "favicon.svg"))
if not mark.isValid():
    raise SystemExit("Invalid Lecturepad mark")


def render(size):
    image = QImage(size, size, QImage.Format.Format_ARGB32_Premultiplied)
    image.fill(Qt.GlobalColor.transparent)
    with QPainter(image) as painter:
        painter.setRenderHint(QPainter.RenderHint.Antialiasing)
        painter.scale(size / 100, size / 100)
        painter.setPen(Qt.PenStyle.NoPen)
        painter.setBrush(QColor("#142820"))
        painter.drawRoundedRect(QRectF(3, 3, 94, 94), 21, 21)
        mark.render(painter, QRectF(12, 13, 76, 76))
    buffer = QBuffer()
    buffer.open(QIODevice.OpenModeFlag.WriteOnly)
    if not image.save(buffer, "PNG"):
        raise RuntimeError("PNG export failed")
    return bytes(buffer.data())


def export():
    sizes = (16, 20, 24, 32, 40, 48, 64, 128, 256)
    entries = pack("<HHH", 0, 1, len(sizes))
    data = b""
    for size in sizes:
        png = render(size)
        offset = 6 + len(sizes) * 16 + len(data)
        entries += pack("<BBBBHHII", size % 256, size % 256, 0, 0, 1, 32, len(png), offset)
        data += png
    (HERE / "lecturepad.ico").write_bytes(entries + data)
    chunks = b""
    for tag, size in [(b"icp4",16), (b"icp5",32), (b"icp6",64), (b"ic07",128),
                      (b"ic08",256), (b"ic09",512), (b"ic10",1024),
                      (b"ic11",32), (b"ic12",64), (b"ic13",256), (b"ic14",512)]:
        png = render(size)
        chunks += tag + pack(">I", len(png) + 8) + png
    (HERE / "lecturepad.icns").write_bytes(b"icns" + pack(">I", len(chunks) + 8) + chunks)
    (STATIC / "lecturepad.png").write_bytes(render(512))


if __name__ == "__main__":
    export()
