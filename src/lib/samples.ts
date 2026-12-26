import { normalizeFormat, type ConfigFormat } from '../conversion/types';

export const FORMAT_SAMPLES: Record<ConfigFormat, string> = {
  yaml: `# Minecraft Server Messages Configuration
server-name: "Emerald Realms"
enabled: true
max-players: 200
maintenance-reason: null
spawn-multiplier: 1.25

messages:
  prefix: "&8[&aServer&8] &r"
  join: "§aWelcome <player> to &lEmerald Realms&r!"
  quit: "&7Goodbye {username}, see you soon."
  balance: "&#FFAA00Balance: %vault_eco_balance% coins."
  announcement: "§x§F§F§5§5§0§0Season Reset #FF0000"
  hex-palette: "Accent 0x00FF00 · Code 123ABC"
  motd-lines:
    - "&bExplore custom dungeons with [party] members"
    - "&eType <command> to claim your daily reward!"
    - 42
    - false
`,
  json: `{
  "display-name": "&aWelcome <player> to Emerald Realms",
  "enabled": true,
  "max-players": 100,
  "version": null,
  "motd": "§cHello §aWorld &lBold &rNormal",
  "colors": {
    "primary": "#FF5500",
    "secondary": "0x00FF00",
    "accent": "123ABC"
  },
  "messages": [
    "Your balance is %vault_eco_balance%",
    "[player] joined {server_name}",
    42,
    false
  ]
}
`,
  properties: `# Minecraft server.properties
motd=&aWelcome &l<player> &rto Emerald Realms!\\nVisit #FFFFFF for rules
server-name=Survival Network
gamemode=survival
difficulty=normal
max-players=100
online-mode=true
enable-command-block=false
view-distance=10
custom-tag=[Server] {username} balance is %vault_eco_balance%
accent-color=0x00FF00
`,
};

export function getSampleConfig(formatOrExtension: ConfigFormat | string): string {
  const format =
    formatOrExtension === 'json' ||
    formatOrExtension === 'yaml' ||
    formatOrExtension === 'properties'
      ? formatOrExtension
      : normalizeFormat(formatOrExtension);
  return FORMAT_SAMPLES[format ?? 'yaml'];
}
