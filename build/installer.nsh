; Custom NSIS hooks for Mooz Desktop installer

!macro customInstall
  ; Ask user whether to enable Start with Windows
  MessageBox MB_YESNO|MB_ICONQUESTION "Do you want Mooz Desktop to start automatically with Windows?" /SD IDNO IDYES _emo_autostart_yes IDNO _emo_autostart_no
  _emo_autostart_yes:
    WriteRegStr HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Mooz Desktop" '"$INSTDIR\Mooz Desktop.exe" --hidden'
    Goto _emo_autostart_done
  _emo_autostart_no:
    DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Mooz Desktop"
  _emo_autostart_done:
  CreateShortCut "$DESKTOP\Mooz Settings.lnk" "$INSTDIR\Mooz Desktop.exe" "--panel" "$INSTDIR\Mooz Desktop.exe" 0
  CreateShortCut "$DESKTOP\Bring Mooz.lnk" "$INSTDIR\Mooz Desktop.exe" "--show" "$INSTDIR\Mooz Desktop.exe" 0
!macroend

!macro customUnInstall
  Delete "$DESKTOP\Mooz Settings.lnk"
  Delete "$DESKTOP\Bring Mooz.lnk"
  ; Clean up autostart registry entry
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "Mooz Desktop"
  DeleteRegValue HKCU "Software\Microsoft\Windows\CurrentVersion\Run" "com.emo.desktop"
  ; Ask whether to remove user settings and conversation memory
  MessageBox MB_YESNO|MB_ICONQUESTION "Remove saved settings and conversation history for Mooz Desktop?" /SD IDNO IDYES _emo_rmdata_yes IDNO _emo_rmdata_no
  _emo_rmdata_yes:
    RMDir /r "$APPDATA\emo-desktop"
    RMDir /r "$APPDATA\Mooz Desktop"
  _emo_rmdata_no:
!macroend

