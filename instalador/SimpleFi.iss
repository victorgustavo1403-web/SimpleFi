; Monta o SimpleFi-Instalador.exe. Use o montar.ps1, que prepara a pasta "pacote" antes.
[Setup]
AppId={{8C0E5B0B-5C0B-4C55-9C2B-0E4B7F0D51F1}
AppName=SimpleFi
AppVersion={#Versao}
AppPublisher=SimpleFi
DefaultDirName={localappdata}\Programs\SimpleFi
DisableProgramGroupPage=yes
PrivilegesRequired=lowest
ArchitecturesAllowed=x64compatible
ArchitecturesInstallIn64BitMode=x64compatible
MinVersion=10.0
OutputDir={#Saida}
OutputBaseFilename=SimpleFi-Instalador
SetupIconFile=simplefi.ico
UninstallDisplayIcon={app}\SimpleFi.exe
Compression=lzma2/max
SolidCompression=yes
WizardStyle=modern
; o PrepareToInstall ja fecha o app antes de trocar os arquivos
CloseApplications=no

[Languages]
Name: "ptbr"; MessagesFile: "compiler:Languages\BrazilianPortuguese.isl"

[Tasks]
Name: "atalho"; Description: "Criar um ícone na área de trabalho"
Name: "iniciar"; Description: "Abrir junto com o Windows"; Flags: unchecked

[InstallDelete]
Type: filesandordirs; Name: "{app}\dist"
Type: files; Name: "{userstartup}\SimpleFi (instalado).lnk"

[Files]
Source: "{#Pacote}\*"; DestDir: "{app}"; Flags: recursesubdirs ignoreversion

[Icons]
Name: "{userprograms}\SimpleFi"; Filename: "{app}\SimpleFi.exe"
Name: "{userdesktop}\SimpleFi"; Filename: "{app}\SimpleFi.exe"; Tasks: atalho
Name: "{userstartup}\SimpleFi (instalado)"; Filename: "{app}\SimpleFi.exe"; Parameters: "/oculto"; Tasks: iniciar

[Run]
Filename: "{app}\SimpleFi.exe"; Description: "Abrir o SimpleFi agora"; Flags: postinstall nowait skipifsilent

[UninstallRun]
Filename: "{app}\SimpleFi.exe"; Parameters: "/sair"; RunOnceId: "Fechar"

[Messages]
ptbr.ConfirmUninstall=Remover o %1? Os seus lançamentos não são apagados: ficam na pasta AppData\Local\SimpleFi.

[Code]
function PrepareToInstall(var NeedsRestart: Boolean): String;
var
  Codigo: Integer;
begin
  Result := '';
  if FileExists(ExpandConstant('{app}\SimpleFi.exe')) then
    Exec(ExpandConstant('{app}\SimpleFi.exe'), '/sair', '', SW_HIDE, ewWaitUntilTerminated, Codigo);
end;
