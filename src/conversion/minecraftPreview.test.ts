import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_LORE_COLOR,
  DEFAULT_MOTD_COLOR,
  extractItemLoreGroups,
  extractMotdPreview,
  extractPreviewEntries,
  parseMinecraftFormattedText,
} from './minecraftPreview';

test('parseMinecraftFormattedText parses legacy codes, hex codes, MiniMessage tags, gradients, and placeholders', () => {
  const legacy = parseMinecraftFormattedText('&a&lWelcome <player> to &#FFAA00Emerald');
  assert.equal(legacy[0].color, '#55FF55');
  assert.equal(legacy[0].bold, true);
  assert.equal(legacy[0].text, 'Welcome ');
  assert.equal(legacy[1].isPlaceholder, true);
  assert.equal(legacy[1].text, '<player>');
  assert.equal(legacy[2].color, '#55FF55');
  assert.equal(legacy[3].color, '#FFAA00');
  assert.equal(legacy[3].bold, false);
  assert.equal(legacy[3].text, 'Emerald');

  const sectionHex = parseMinecraftFormattedText('§x§F§F§5§5§0§0Season Reset');
  assert.equal(sectionHex[0].color, '#FF5500');
  assert.equal(sectionHex[0].text, 'Season Reset');

  const mini = parseMinecraftFormattedText('<red><b>Alert</b></red> %vault_rank%');
  assert.equal(mini[0].color, '#FF5555');
  assert.equal(mini[0].bold, true);
  assert.equal(mini[0].text, 'Alert');
  assert.equal(mini[1].color, '#FFFFFF');
  assert.equal(mini[1].bold, false);
  assert.equal(mini[2].isPlaceholder, true);
  assert.equal(mini[2].text, '%vault_rank%');

  const grad = parseMinecraftFormattedText('<gradient:#FF0000:#0000FF>ABC</gradient>');
  assert.equal(grad.length, 3);
  assert.equal(grad[0].color, '#FF0000');
  assert.equal(grad[2].color, '#0000FF');

  const vanillaLore = parseMinecraftFormattedText('Plain lore &bColored', {
    defaultColor: DEFAULT_LORE_COLOR,
    defaultItalic: true,
  });
  assert.equal(vanillaLore[0].color, DEFAULT_LORE_COLOR);
  assert.equal(vanillaLore[0].italic, true);
  assert.equal(vanillaLore[1].color, '#55FFFF');
  assert.equal(vanillaLore[1].italic, false);
});

test('extractPreviewEntries extracts preview rows and accurate 1-based line numbers from YAML, JSON, and Properties', () => {
  const yamlEntries = extractPreviewEntries(
    'server-name: "ᴇᴍᴇʀᴀʟᴅ"\nmessages:\n  join: "&aᴡᴇʟᴄᴏᴍᴇ <player>"\nmax: 200',
    'yaml'
  );
  assert.equal(yamlEntries.length, 2);
  assert.equal(yamlEntries[0].path, 'server-name');
  assert.equal(yamlEntries[0].line, 1);
  assert.equal(yamlEntries[1].path, 'messages.join');
  assert.equal(yamlEntries[1].line, 3);

  const jsonEntries = extractPreviewEntries('{\n  "count": 5,\n  "motd": "<green>ʜɪ"\n}', 'json');
  assert.equal(jsonEntries.length, 1);
  assert.equal(jsonEntries[0].path, 'motd');
  assert.equal(jsonEntries[0].line, 3);

  const propEntries = extractPreviewEntries('# comment\nport=25565\nmotd=&aʜᴇʟʟᴏ\\nᴡᴏʀʟᴅ\n', 'properties');
  assert.equal(propEntries.length, 1);
  assert.equal(propEntries[0].path, 'motd');
  assert.equal(propEntries[0].rawText, '&aʜᴇʟʟᴏ\nᴡᴏʀʟᴅ');
  assert.equal(propEntries[0].line, 3);

  const txtEntries = extractPreviewEntries('&aʟɪɴᴇ ᴏɴᴇ\n\n<gold>ʟɪɴᴇ ᴛʜʀᴇᴇ <player>', 'txt');
  assert.equal(txtEntries.length, 2);
  assert.equal(txtEntries[0].path, 'line 1');
  assert.equal(txtEntries[0].line, 1);
  assert.equal(txtEntries[1].path, 'line 3');
  assert.equal(txtEntries[1].line, 3);
});

test('extractPreviewEntries handles <60, 60, 100, 500, and 1000+ messages across formats without truncation', () => {
  for (const count of [25, 60, 100, 500, 1000]) {
    const yamlLines = Array.from(
      { length: count },
      (_, idx) => `msg_${idx + 1}: "&aMessage #${idx + 1} <player>"`
    ).join('\n');
    const yamlEntries = extractPreviewEntries(yamlLines, 'yaml');
    assert.equal(yamlEntries.length, count);
    assert.equal(yamlEntries[0].path, 'msg_1');
    assert.equal(yamlEntries[count - 1].path, `msg_${count}`);
    assert.equal(yamlEntries[count - 1].rawText, `&aMessage #${count} <player>`);
    assert.equal(yamlEntries[count - 1].line, count);

    const jsonObj: Record<string, string> = {};
    for (let i = 0; i < count; i++) {
      jsonObj[`line_${i + 1}`] = `&#FFAA00Line ${i + 1}`;
    }
    const jsonEntries = extractPreviewEntries(JSON.stringify(jsonObj), 'json');
    assert.equal(jsonEntries.length, count);
    assert.equal(jsonEntries[count - 1].path, `line_${count}`);

    const propLines = Array.from(
      { length: count },
      (_, idx) => `prop_${idx + 1}=§bEntry ${idx + 1}`
    ).join('\n');
    const propEntries = extractPreviewEntries(propLines, 'properties');
    assert.equal(propEntries.length, count);
    assert.equal(propEntries[count - 1].path, `prop_${count}`);
    assert.equal(propEntries[count - 1].line, count);
  }
});

test('extractPreviewEntries preserves empty messages and long messages across YAML, JSON, and Properties', () => {
  const longText = `&a${'EmeraldRealms'.repeat(60)} <player>`;

  const yamlInput = `empty_msg: ""\nlong_msg: "${longText}"`;
  const yamlEntries = extractPreviewEntries(yamlInput, 'yaml');
  assert.equal(yamlEntries.length, 2);
  assert.equal(yamlEntries[0].path, 'empty_msg');
  assert.equal(yamlEntries[0].rawText, '');
  assert.equal(yamlEntries[1].path, 'long_msg');
  assert.equal(yamlEntries[1].rawText, longText);

  const jsonInput = JSON.stringify({ empty_msg: '', long_msg: longText });
  const jsonEntries = extractPreviewEntries(jsonInput, 'json');
  assert.equal(jsonEntries.length, 2);
  assert.equal(jsonEntries[0].rawText, '');
  assert.equal(jsonEntries[1].rawText, longText);

  const propInput = `empty_msg=\nlong_msg=${longText}`;
  const propEntries = extractPreviewEntries(propInput, 'properties');
  assert.equal(propEntries.length, 2);
  assert.equal(propEntries[0].path, 'empty_msg');
  assert.equal(propEntries[0].rawText, '');
  assert.equal(propEntries[1].path, 'long_msg');
  assert.equal(propEntries[1].rawText, longText);
});

test('extractItemLoreGroups groups list lore with sibling item title and preserves jump lines', () => {
  const yaml = [
    'items:',
    '  emerald_blade:',
    '    display-name: "&a&lEmerald Blade"',
    '    lore:',
    '      - "Forged in the deep caves"',
    '      - "&7Damage: +12"',
  ].join('\n');
  const entries = extractPreviewEntries(yaml, 'yaml');
  const groups = extractItemLoreGroups(entries);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].titleEntry?.rawText, '&a&lEmerald Blade');
  assert.equal(groups[0].titleEntry?.line, 3);
  assert.equal(groups[0].lines.length, 2);
  assert.equal(groups[0].lines[0].entry.line, 5);
  assert.equal(groups[0].lines[0].segments[0].color, DEFAULT_LORE_COLOR);
  assert.equal(groups[0].lines[0].segments[0].italic, true);
  assert.equal(groups[0].lines[1].segments[0].color, '#AAAAAA');
});

test('extractMotdPreview extracts server name, max-players, and up to two MOTD lines across formats', () => {
  const props = 'server-name=Emerald Network\nmax-players=250\nmotd=Line One\\n&aLine Two';
  const propEntries = extractPreviewEntries(props, 'properties');
  const motd = extractMotdPreview(propEntries, props);
  assert.ok(motd);
  assert.equal(motd.serverNameText, 'Emerald Network');
  assert.equal(motd.serverNameEntry?.line, 1);
  assert.equal(motd.maxPlayersText, '250');
  assert.equal(motd.lines.length, 2);
  assert.equal(motd.lines[0].segments[0].color, DEFAULT_MOTD_COLOR);
  assert.equal(motd.lines[0].line, 3);
  assert.equal(motd.lines[1].segments[0].color, '#55FF55');
});
