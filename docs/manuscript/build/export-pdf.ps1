# Updates every field in GRADCONNECT-Panel-Remarks.docx (captions, cross-references,
# contents and lists), saves it, and exports the PDF. Each step is its own
# process with its own Word: in one process, handles left by the first step
# keep the export from ever finishing.
$ErrorActionPreference = 'Stop'
$root = Split-Path $PSScriptRoot -Parent
$docx = Join-Path $root 'GRADCONNECT-Panel-Remarks.docx'
$pdf = Join-Path $root 'GRADCONNECT-Panel-Remarks.pdf'

function Invoke-Step([scriptblock] $work, [int] $seconds) {
    $job = Start-Job $work -ArgumentList $docx, $pdf
    $null = Wait-Job $job -Timeout $seconds
    Receive-Job $job
    if ($job.State -ne 'Completed') { throw "step did not finish: $($job.State)" }
}

Invoke-Step -seconds 300 -work {
    param($docx)
    $word = New-Object -ComObject Word.Application
    $word.Visible = $false; $word.DisplayAlerts = 0
    $doc = $word.Documents.Open($docx, $false, $false)
    # Numbers first, then what refers to them; page numbers settle on the second pass.
    foreach ($pass in 1..2) { $null = $doc.Fields.Update(); $doc.Repaginate() }
    "fields: $($doc.Fields.Count), pages: $($doc.ComputeStatistics(2))"
    $doc.Save(); $doc.Close($false); $word.Quit()
}
Invoke-Step -seconds 300 -work {
    param($docx, $pdf)
    $word = New-Object -ComObject Word.Application
    $word.Visible = $false; $word.DisplayAlerts = 0
    $doc = $word.Documents.Open($docx, $false, $true)
    $doc.ExportAsFixedFormat($pdf, 17)
    $doc.Close($false); $word.Quit()
    'exported'
}
