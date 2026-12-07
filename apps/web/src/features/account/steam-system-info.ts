export type SteamSystemInfo = {
  distro: string;
  kernel: string;
  cpu: string;
  gpu: string;
  gpuDriver: string;
  ram: string;
};

export function parseSteamSystemInfo(raw: string): SteamSystemInfo {
  const text = raw.replace(/\r\n?/g, "\n");
  const section = (name: string) => {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = text.match(
      new RegExp(`(?:^|\\n)${escaped}:\\s*\\n([\\s\\S]*?)(?=\\n[^\\s:\\n][^\\n:]*:\\s*\\n|$)`, "i"),
    );
    return match?.[1] ?? "";
  };
  const line = (source: string, label: string) =>
    source.match(new RegExp(`^\\s*${label}:\\s*(.+)$`, "im"))?.[1]?.trim() ?? "";
  const os = section("Operating System");
  const video = section("Video Card");
  const memory = line(section("Memory"), "RAM");
  const mb = memory.match(/^([\d,.]+)\s*m(?:i)?b\b/i);
  const gpuRaw = line(video, "Driver");
  const gpu = gpuRaw
    .replace(/\/PCIe\/SSE\d+.*$/i, "")
    .replace(/^NVIDIA Corporation\s+/i, "")
    .trim();
  const version = line(video, "Driver Version");
  const gpuDriver = version.replace(/^\d+(?:\.\d+)+(?:\s+|$)/, "").trim() || version;
  return {
    distro:
      os
        .split("\n")
        .map((value) => value.trim())
        .find((value) => value && !value.includes(":"))
        ?.replace(/\s*\(64 bit\)\s*$/i, "") ?? "",
    kernel: line(os, "Kernel Version"),
    cpu: line(section("Processor Information"), "CPU Brand"),
    gpu,
    gpuDriver,
    ram: mb ? `${Math.ceil(Number(mb[1].replace(/,/g, "")) / 1024)} GB` : memory,
  };
}
