# The updater uses /RELAUNCH. Disable the generic electron-builder force-run flag
# so silent deployment has a single explicit relaunch switch.
!undef isForceRun
!define isForceRun `0 == 1`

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
    Push $R0
    Push $R1
    ${GetParameters} $R0
    ClearErrors
    ${GetOptions} $R0 "/RELAUNCH" $R1
    ${IfNot} ${Errors}
    ${AndIf} $R1 == ""
      ${StdUtils.ExecShellAsUser} $0 "$appExe" "open" ""
    ${EndIf}
    ClearErrors
    Pop $R1
    Pop $R0
  ${EndIf}
!macroend
