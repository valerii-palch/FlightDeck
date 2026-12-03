// Small, synthetic-only review previews in CI logs for clients unable to download ZIP artifacts.
const {readdirSync,readFileSync,writeFileSync,mkdtempSync}=require('node:fs');
const {join,resolve}=require('node:path');
const {tmpdir}=require('node:os');
const {execFileSync}=require('node:child_process');
const folder=resolve(__dirname,'ui-artifacts'),scratch=mkdtempSync(join(tmpdir(),'flightdeck-visual-'));
for(const name of readdirSync(folder).filter(n=>/^flight-updates-(home|empty|planner|loading(?:-a350|-b777)?|fuel|fleet(?:-a350|-b777)?|profile|catalog|prompt|weather)-(960|1400)\.png$/.test(n))){
 const source=join(folder,name),output=join(scratch,name+'.jpg');
 if(process.platform==='win32'){
  const script=join(scratch,'preview.ps1');
  writeFileSync(script,`param([string]$Source,[string]$Destination)
Add-Type -AssemblyName System.Drawing
$image=[System.Drawing.Image]::FromFile($Source)
$bitmap=New-Object System.Drawing.Bitmap(720,([int](720*$image.Height/$image.Width)))
$graphics=[System.Drawing.Graphics]::FromImage($bitmap)
$graphics.DrawImage($image,0,0,$bitmap.Width,$bitmap.Height)
$codec=[System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object MimeType -eq 'image/jpeg'
$parameters=New-Object System.Drawing.Imaging.EncoderParameters(1)
$parameters.Param[0]=New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality,([long]55))
$bitmap.Save($Destination,$codec,$parameters)
$graphics.Dispose();$bitmap.Dispose();$image.Dispose()
`);
  execFileSync('powershell',['-NoProfile','-File',script,source,output],{stdio:'pipe'});
 }else execFileSync('sips',['-s','format','jpeg','-s','formatOptions','55','-Z','720',source,'--out',output],{stdio:'pipe'});
 console.log('FLIGHTDECK_VISUAL '+name.replace('.png','')+' '+readFileSync(output).toString('base64'));
}
