Option Explicit
' Hidden AutoFish Discord presence launcher.
' Copied to %LOCALAPPDATA%\AutoFish and opened by the one-time autofish-presence:// link.
Dim fso, shell, dir, scriptPath, configPath, nodePathFile, nodePath
Set fso = CreateObject("Scripting.FileSystemObject")
Set shell = CreateObject("WScript.Shell")
dir = fso.GetParentFolderName(WScript.ScriptFullName)
scriptPath = fso.BuildPath(dir, "discord-presence.js")
configPath = fso.BuildPath(dir, "presence.config.json")
If Not fso.FileExists(scriptPath) Then WScript.Quit 1
If Not fso.FileExists(configPath) Then WScript.Quit 1

nodePath = ""
nodePathFile = fso.BuildPath(dir, "node-path.txt")
If fso.FileExists(nodePathFile) Then
  On Error Resume Next
  nodePath = Trim(fso.OpenTextFile(nodePathFile, 1).ReadLine)
  On Error GoTo 0
End If
If nodePath = "" Or Not fso.FileExists(nodePath) Then
  nodePath = shell.ExpandEnvironmentStrings("%ProgramFiles%\nodejs\node.exe")
  If Not fso.FileExists(nodePath) Then nodePath = "node.exe"
End If

On Error Resume Next
shell.Run """" & nodePath & """ """ & scriptPath & """ --config """ & configPath & """", 0, False
If Err.Number <> 0 Then WScript.Quit 1
