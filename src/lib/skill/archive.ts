import fs from "node:fs/promises";
import path from "node:path";
import JSZip from "jszip";
import type { AppConfig } from "@/lib/config";

export async function buildSkillZipBuffer(_cfg?: AppConfig): Promise<Buffer> {
  void _cfg;
  const skillRoot = path.resolve(/*turbopackIgnore: true*/ process.cwd(), "skill");
  const [skillMd, burmeseCraftMd] = await Promise.all([
    fs.readFile(path.join(skillRoot, "SKILL.md"), "utf8"),
    fs.readFile(path.join(skillRoot, "references", "burmese-craft.md"), "utf8"),
  ]);

  const zip = new JSZip();
  zip.file("sar-oak-sin/SKILL.md", skillMd);
  zip.file("sar-oak-sin/references/burmese-craft.md", burmeseCraftMd);

  return zip.generateAsync({
    type: "nodebuffer",
    compression: "DEFLATE",
    compressionOptions: { level: 9 },
  });
}
