!macro customInstall
  !ifndef DO_NOT_CREATE_START_MENU_SHORTCUT
    # Repair a missing Start link when the normal upgrade keeps existing shortcuts.
    ${IfNot} ${FileExists} "$newStartMenuLink"
      !insertmacro createMenuDirectory
      CreateShortCut "$newStartMenuLink" "$appExe" "" "$appExe" 0 "" "" "${APP_DESCRIPTION}"
    ${EndIf}
    ${If} ${FileExists} "$newStartMenuLink"
      WinShell::SetLnkAUMI "$newStartMenuLink" "${APP_ID}"
      System::Call 'Shell32::SHChangeNotify(i 0x2000, i 5, w "$newStartMenuLink", p 0)'
    ${EndIf}
  !endif
  ${If} ${Silent}
  ${AndIfNot} ${isForceRun}
    ${StdUtils.ExecShellAsUser} $0 "$appExe" "open" ""
  ${EndIf}
!macroend
