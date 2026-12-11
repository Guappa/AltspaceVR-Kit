// ::ffff:0:0/96, IPv4 callers as a dual-stack socket reports them
const MAPPED_PREFIX = "0:0:0:0:0:ffff:";

// One subscriber holds a whole IPv6 /64, so the limit counts a /64 as one address; IPv4 and IPv4-mapped stay whole.
export function addressKey(address: string): string {
  const zone = address.indexOf("%");
  const bare = (zone < 0 ? address : address.slice(0, zone)).toLowerCase();
  if (!bare.includes(":")) return bare;
  const groups = ipv6Groups(bare);
  if (groups.join(":").startsWith(MAPPED_PREFIX)) return embeddedIpv4(groups[6]!, groups[7]!);
  return `${groups.slice(0, 4).join(":")}::/64`;
}

// the eight groups without leading zeros, a dotted IPv4 tail written as its two groups
function ipv6Groups(address: string): string[] {
  const dotted = /^(.*:)(\d+)\.(\d+)\.(\d+)\.(\d+)$/.exec(address);
  const hex = dotted ? `${dotted[1]}${hexGroup(dotted[2]!, dotted[3]!)}:${hexGroup(dotted[4]!, dotted[5]!)}` : address;
  const [head = "", tail] = hex.split("::");
  const left = head ? head.split(":") : [];
  const right = tail ? tail.split(":") : [];
  const groups = tail === undefined ? left : [...left, ...Array<string>(8 - left.length - right.length).fill("0"), ...right];
  return groups.map((group) => group.replace(/^0+(?=.)/, ""));
}

const hexGroup = (high: string, low: string): string => ((Number(high) << 8) | Number(low)).toString(16);

function embeddedIpv4(high: string, low: string): string {
  const value = (Number.parseInt(high, 16) << 16) | Number.parseInt(low, 16);
  return [24, 16, 8, 0].map((shift) => (value >>> shift) & 0xff).join(".");
}
