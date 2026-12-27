#ifndef AppVersion
  #error AppVersion must be provided
#endif

[Setup]
AppId=Lecturepad.Desktop
AppName=Lecturepad
AppVersion={#AppVersion}
DefaultDirName={localappdata}\Programs\Lecturepad
DefaultGroupName=Lecturepad
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
OutputDir={#ArtifactDir}
OutputBaseFilename={#OutputBaseFilename}
SetupIconFile={#IconFile}
UninstallDisplayIcon={app}\Lecturepad.exe
Compression=lzma2
SolidCompression=yes
WizardStyle=modern

[Tasks]
Name: "desktopicon"; Description: "Create a desktop shortcut"; GroupDescription: "Additional shortcuts:"; Flags: unchecked

[Files]
Source: "{#AppFiles}\*"; DestDir: "{app}"; Flags: ignoreversion recursesubdirs createallsubdirs

[Icons]
Name: "{group}\Lecturepad"; Filename: "{app}\Lecturepad.exe"; IconFilename: "{app}\Lecturepad.exe"; AppUserModelID: "Lecturepad.Desktop"
Name: "{autodesktop}\Lecturepad"; Filename: "{app}\Lecturepad.exe"; IconFilename: "{app}\Lecturepad.exe"; AppUserModelID: "Lecturepad.Desktop"; Tasks: desktopicon
