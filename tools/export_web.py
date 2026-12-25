"""Write docs/models.json (palette + one record per model) for the browser game."""
import json, os
import build_models as build

recs = [json.dumps(dict(palette=[list(build.PAL[n]) for n in build.NAMES]))]
for b in build.BUILDERS:
    recs.append(json.dumps(b().web(), separators=(",", ":")))
out = os.path.join(build.ROOT, "docs", "models.json")
open(out, "w").write("[\n" + ",\n".join(recs) + "\n]\n")
print("wrote", out)
