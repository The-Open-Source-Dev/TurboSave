!macro customInstall
  ${If} ${Silent}
  ${AndIfNot} ${isForceRun}
    ${StdUtils.ExecShellAsUser} $0 "$appExe" "open" ""
  ${EndIf}
!macroend
