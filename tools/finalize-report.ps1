# Finalize the report using Microsoft Word:
#  1) update the table of contents with real page numbers;
#  2) make the TOC entries compact so they fit on one page;
#  3) freeze the TOC into plain text (remove the field);
#  4) export a PDF.
#
# Run from the project root:
#   powershell -ExecutionPolicy Bypass -File tools\finalize-report.ps1
$ErrorActionPreference = "Stop"

$root = Split-Path -Parent $PSScriptRoot
$docx = Join-Path $root "deliverables\report.docx"
$pdf  = Join-Path $root "deliverables\report.pdf"

if (-not (Test-Path $docx)) {
    throw "Not found: $docx. Build it first: python tools\build-report.py"
}

# Close the file if it is already open in Word.
try {
    $open = [Runtime.InteropServices.Marshal]::GetActiveObject("Word.Application")
    foreach ($d in @($open.Documents)) {
        if ($d.FullName -eq $docx) { $d.Close(0) }
    }
} catch {}

# Reuse a running Word if there is one, otherwise start our own.
$createdWord = $false
try {
    $word = [Runtime.InteropServices.Marshal]::GetActiveObject("Word.Application")
} catch {
    $word = New-Object -ComObject Word.Application
    $createdWord = $true
}
$word.Visible = $false
$word.DisplayAlerts = 0

$doc = $word.Documents.Open($docx)

try {
    # Russian Word names the TOC styles "Oglavlenie 1" and "Oglavlenie 2".
    # Build the names from char codes so the file does not depend on encoding.
    $base = [string]::Join('', @(0x041E,0x0433,0x043B,0x0430,0x0432,0x043B,0x0435,0x043D,0x0438,0x0435 | ForEach-Object { [char]$_ }))
    foreach ($suffix in @(" 1", " 2")) {
        try {
            $style = $doc.Styles.Item("$base$suffix")
            $style.ParagraphFormat.SpaceBefore = 0
            $style.ParagraphFormat.SpaceAfter = 0
            $style.ParagraphFormat.LineSpacingRule = 0
        } catch {}
    }

    foreach ($t in @($doc.TablesOfContents)) { $t.Update() }

    if ($doc.TablesOfContents.Count -gt 0) {
        $doc.TablesOfContents.Item(1).Range.Fields.Unlink()
    }

    $doc.Save()
    $doc.ExportAsFixedFormat($pdf, 17)

    Write-Output ("DOCX: " + $docx)
    Write-Output ("PDF:  " + $pdf)
} finally {
    $doc.Close(0)
    if ($createdWord) {
        $word.Quit()
        [System.Runtime.InteropServices.Marshal]::ReleaseComObject($word) | Out-Null
    }
}
