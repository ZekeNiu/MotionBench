"""Build the offline standalone report from checked-in source and vendor files."""
from pathlib import Path
import base64
import json
import subprocess
import hashlib

ROOT = Path(__file__).resolve().parents[1]
SRC = ROOT / "src"
manifest = json.loads((ROOT / "vendor" / "versions.json").read_text(encoding="utf-8"))
for dependency in manifest["dependencies"]:
    for file_key, hash_key in [("file", "sha256"), ("license_file", "license_sha256")]:
        path = ROOT / "vendor" / dependency[file_key]
        if hashlib.sha256(path.read_bytes()).hexdigest() != dependency[hash_key]:
            raise SystemExit("Pinned dependency checksum mismatch: " + str(path))
package = json.loads((ROOT / "package.json").read_text(encoding="utf-8"))
version = package["version"]
if not isinstance(version, str) or not version.strip():
    raise SystemExit("Missing application version in package.json")
pieces = ["window.RingsideBuild=Object.freeze(" + json.dumps({"version": version}) + ");"]
for name in ["ringside-calc.js", "ringside-fvp.js", "ringside-sprint-fvp.js", "ringside-sprint-elasticity.js", "ringside-sprint-fvp-confidence.js", "ringside-sources.js", "ringside-cpet-reference.js", "ringside-iso-reference.js", "ringside-definitions.js"]:
    path = SRC / name
    subprocess.run(["node", "--check", str(path)], check=True)
    pieces.append(path.read_text(encoding="utf-8"))
image = base64.b64encode((ROOT / "body-map-front.png").read_bytes()).decode("ascii")
pieces.append("window.RingsideBodyImage=" + json.dumps("data:image/png;base64," + image) + ";")
for name in ["html2canvas.min.js", "jspdf.umd.min.js", "exceljs.min.js"]:
    path = ROOT / "vendor" / name
    if not path.exists():
        raise SystemExit("Missing pinned offline dependency: " + str(path))
    pieces.append(path.read_text(encoding="utf-8"))
for name in ["ringside-calculations.js", "ringside-tests.js", "ringside-metric-semantics.js", "ringside-classifications.js", "ringside-scoring.js", "ringside-generic-report.js", "ringside-model.js", "ringside-acquisition.js", "ringside-evaluation.js", "ringside-longitudinal-views.js", "ringside-longitudinal-store.js", "ringside-horizontal-store.js", "ringside-team-store.js", "ringside-store.js", "ringside-interventions.js", "ringside-report-appearance.js", "ringside-viz.js", "ringside-report.js", "ringside-generic-report-ui.js", "ringside-ai-settings.js", "ringside-settings.js", "ringside-pdf.js", "ringside-picker.js", "ringside-excel.js", "ringside-excel-v3.js", "ringside-profile.js", "ringside-context-ui.js", "ringside-classification-ui.js", "ringside-management.js", "ringside-entry-session.js", "ringside-fvp-entry.js", "ringside-sprint-fvp-entry.js", "ringside-excel-flow.js", "ringside-result-display.js", "ringside-longitudinal.js", "ringside-comparison.js", "ringside-horizontal.js", "ringside-team.js", "ringside-team-view.js", "ringside-longitudinal-view.js", "ringside-longitudinal-controller.js", "ringside-horizontal-view.js", "ringside-team-comparison-view.js", "ringside-horizontal-setup.js", "ringside-report-selection.js", "ringside-horizontal-controller.js", "ringside-team-selection.js", "ringside-team-controller.js", "ringside-report-owner.js", "ringside-pairing.js", "ringside-assessment.js", "ringside-team-training.js",
             "ringside-advice.js", "ringside-sections.js", "ringside-team-privacy.js", "ringside-batch.js",
             "ringside-delivery.js", "ringside-app.js"]:
    path = SRC / name
    subprocess.run(["node", "--check", str(path)], check=True)
    pieces.append(path.read_text(encoding="utf-8"))
shell = (SRC / "ringside-shell.html").read_text(encoding="utf-8")
assert shell.count("<!-- RINGSIDE_STYLES -->") == 1
styles = ["ringside.css", "ringside-workflow.css", "ringside-management-refinement.css", "ringside-report-refinement.css", "ringside-generic-report-ui.css", "ringside-excel.css", "ringside-fvp.css", "ringside-longitudinal.css", "ringside-horizontal.css", "ringside-report-selection.css", "ringside-team.css", "ringside-team-selection.css",
          "team-training.css", "advice.css", "batch.css", "report-controls.css",
          "workspace.css", "entry-fields.css", "management-polish.css", "report-polish.css"]
shell = shell.replace("<!-- RINGSIDE_STYLES -->", "<style>\n" + "\n".join((SRC / name).read_text(encoding="utf-8") for name in styles) + "\n</style>")
assert shell.count("<!-- RINGSIDE_SCRIPTS -->") == 1
script_tags = "\n".join("<script>\n" + code.replace("</script", "<\\/script") + "\n</script>" for code in pieces)
result = shell.replace("<!-- RINGSIDE_SCRIPTS -->", script_tags)
destination = ROOT / "MotionBench.html"
# Use identical artifact bytes on Windows and Linux; source newlines normalize on read.
destination.write_bytes(result.encode("utf-8"))
# The retired root alias stays absent; the daily entry URL is MotionBench.html.
print(f"Built {destination.name}: {destination.stat().st_size:,} bytes; {len(pieces)} offline scripts")
