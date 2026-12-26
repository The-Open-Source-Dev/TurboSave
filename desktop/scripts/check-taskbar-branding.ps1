param([int]$TargetProcessId = 0)
$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing
Add-Type @'
using System;
using System.Runtime.InteropServices;
namespace TurboSaveBrandingProbe {
 [StructLayout(LayoutKind.Sequential)] public struct PropertyKey { public Guid fmtid; public uint pid; }
 [StructLayout(LayoutKind.Explicit,Size=24)] public struct Variant { [FieldOffset(0)] public ushort vt; [FieldOffset(8)] public IntPtr pointer; }
 [ComImport,Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"),InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
 public interface PropertyStore {
  [PreserveSig] int GetCount(out uint count);
  [PreserveSig] int GetAt(uint index,out PropertyKey key);
  [PreserveSig] int GetValue(ref PropertyKey key,out Variant value);
  [PreserveSig] int SetValue(ref PropertyKey key,ref Variant value);
  [PreserveSig] int Commit();
 }
 public static class Probe {
  [DllImport("shell32.dll")] static extern int SHGetPropertyStoreForWindow(IntPtr hwnd,ref Guid iid,[MarshalAs(UnmanagedType.Interface)] out PropertyStore store);
  [DllImport("ole32.dll")] static extern int PropVariantClear(ref Variant value);
  [DllImport("user32.dll",CharSet=CharSet.Unicode,SetLastError=true)]
  static extern IntPtr SendMessageTimeout(IntPtr hwnd,uint message,IntPtr wParam,IntPtr lParam,uint flags,uint timeout,out IntPtr result);
  public static IntPtr ReadIcon(IntPtr hwnd,int size) {
   IntPtr result;
   if(SendMessageTimeout(hwnd,0x7f,(IntPtr)size,IntPtr.Zero,2,2000,out result)==IntPtr.Zero)
     throw new System.ComponentModel.Win32Exception(Marshal.GetLastWin32Error());
   return result;
  }
  public static string Read(IntPtr hwnd,uint id) {
   Guid iid=new Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"); PropertyStore store;
   Marshal.ThrowExceptionForHR(SHGetPropertyStoreForWindow(hwnd,ref iid,out store));
   try { var key=new PropertyKey{fmtid=new Guid("9f4c2855-9f79-4b39-a8d0-e1d42de1d5f3"),pid=id}; Variant value;
    Marshal.ThrowExceptionForHR(store.GetValue(ref key,out value));
    try{return value.vt==31?Marshal.PtrToStringUni(value.pointer):null;}finally{PropVariantClear(ref value);}
   }finally{Marshal.ReleaseComObject(store);}
  }
 }
}
'@
if ($TargetProcessId) { $taskProcess = Get-Process -Id $TargetProcessId } else {
    $taskProcesses = @(Get-Process -Name 'TurboSave Desktop' | Where-Object MainWindowHandle -NE 0)
    if ($taskProcesses.Count -ne 1) { throw 'Expected exactly one visible TurboSave window. Supply TargetProcessId.' }
    $taskProcess = $taskProcesses[0]
}
if (-not $taskProcess.MainWindowHandle) { throw 'The target has no visible window.' }
$taskHandle = $taskProcess.MainWindowHandle
$taskOutput = Join-Path (Split-Path -Parent $PSScriptRoot) 'artifacts\taskbar-branding'
New-Item -ItemType Directory -Path $taskOutput -Force | Out-Null
$windowIcons = [ordered]@{}
foreach ($taskKind in @(@{Name='small';Value=0},@{Name='big';Value=1})) {
    $taskIconHandle = [TurboSaveBrandingProbe.Probe]::ReadIcon($taskHandle,$taskKind.Value)
    $windowIcons[$taskKind.Name] = $null
    if ($taskIconHandle -ne [IntPtr]::Zero) {
        $taskBitmap = [System.Drawing.Icon]::FromHandle($taskIconHandle).ToBitmap()
        try {
            $imagePath = Join-Path $taskOutput ('window-'+$taskKind.Name+'.png')
            $taskBitmap.Save($imagePath,[System.Drawing.Imaging.ImageFormat]::Png)
            $windowIcons[$taskKind.Name] = $imagePath
        } finally { $taskBitmap.Dispose() }
    }
}
$startFolders = @([Environment]::GetFolderPath('Programs'),[Environment]::GetFolderPath('CommonPrograms'))
$shell = New-Object -ComObject Shell.Application
$shortcutReader = New-Object -ComObject WScript.Shell
function Get-ShortcutAppId($Item) {
    if ($null -ne $Item) { $Item.ExtendedProperty('System.AppUserModel.ID') }
}
$startMenuShortcuts = @(
    foreach ($folder in $startFolders) {
        $link = Join-Path $folder 'TurboSave Desktop.lnk'
        if (!(Test-Path -LiteralPath $link)) { continue }
        $target = $shortcutReader.CreateShortcut($link)
        if ($target.TargetPath -ne $taskProcess.Path) { continue }
        $namespace = $shell.NameSpace($folder)
        $item = if ($null -ne $namespace) { $namespace.ParseName('TurboSave Desktop.lnk') }
        [ordered]@{
            path=$link
            appId=(Get-ShortcutAppId $item)
            target=$target.TargetPath
            icon=$target.IconLocation
        }
    }
)
$windowAppId = [TurboSaveBrandingProbe.Probe]::Read($taskHandle,5)
$apps = $shell.NameSpace('shell:AppsFolder')
$appEntry = if($windowAppId -and $apps) { $apps.ParseName($windowAppId) }
$appsFolderEntry = if($appEntry) {
    [ordered]@{name=$appEntry.Name;target=$appEntry.ExtendedProperty('System.Link.TargetParsingPath')}
}
$taskReport = [ordered]@{
    processId=$taskProcess.Id
    executable=$taskProcess.Path
    appId=$windowAppId
    relaunchCommand=[TurboSaveBrandingProbe.Probe]::Read($taskHandle,2)
    taskbarIconResource=[TurboSaveBrandingProbe.Probe]::Read($taskHandle,3)
    relaunchDisplayName=[TurboSaveBrandingProbe.Probe]::Read($taskHandle,4)
    startMenuShortcuts=$startMenuShortcuts
    appsFolderEntry=$appsFolderEntry
    windowIcons=$windowIcons
}
$taskReport | ConvertTo-Json | Set-Content -LiteralPath (Join-Path $taskOutput 'windows-properties.json') -Encoding UTF8
$taskReport | ConvertTo-Json
