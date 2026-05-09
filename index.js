const fs = require("fs");
const { spawn } = require("child_process");
const config = require("./config.json");
const tmi = require("tmi.js");

const executeCfgPath = config.execute_cmd_cfg;
const executeKey = config.execute_key || "F13";
const crosshairRevertMs = config.crosshair_revert_ms || 60000;

async function listen() {
  const client = new tmi.Client({
    options: { debug: false, messagesLogLevel: "info" },
    connection: {
      reconnect: true,
      secure: true,
    },
    channels: [config.username],
  });
  client.connect().catch(console.error);
  client.on("message", (channel, tags, message, self) => {
    if (self) return;
    if (tags["custom-reward-id"] === config.troll_reward_id) {
      if (message.toLowerCase() === "jump") {
        execGameCommand("+jump");
        setTimeout(() => execGameCommand("-jump"), 100);
        console.log(tags["username"] + " just made you jump");
      }

      if (message.toLowerCase() === "silence") {
        execGameCommand("volume " + 0.0);
        setTimeout(() => execGameCommand("volume " + config.volume), 15000);
        console.log(tags["username"] + " just made your game silent");
      }
      if (message.toLowerCase() === "atomsens") {
        execGameCommand("sensitivity " + config.sensitivity * 10);
        setTimeout(
          () => execGameCommand("sensitivity " + config.sensitivity / 10),
          500
        );
        setTimeout(
          () => execGameCommand("sensitivity " + config.sensitivity),
          500
        );
        console.log(tags["username"] + " just gave you atomsens");
      }
      if (message.toLowerCase() === "schweineaim") {
        execGameCommand("+right");
        setTimeout(() => execGameCommand("-right"), 100);
        console.log(tags["username"] + " just made you have schweineaim");
      }

      if (message.toLowerCase() === "droprifle") {
        execGameCommand("slot1");
        setTimeout(() => execGameCommand("drop"), 100);
        setTimeout(() => execGameCommand("lastinv"), 100);
        
        
        console.log(tags["username"] + " just made you drop your rifle");
      }
      if (message.toLowerCase() === "droppistol") {
        execGameCommand("slot2");
        setTimeout(() => execGameCommand("drop"), 100);
        setTimeout(() => execGameCommand("lastinv"), 100);
        console.log(tags["username"] + " just made you drop your pistol");
      }
    }
    if (tags["custom-reward-id"] === config.crosshair_reward_id) {
      const commands = getCrosshair(message);
      if (commands.length === 0) {
        console.warn("No valid crosshair command data found in message:", message);
        return;
      }

      execGameCommand(commands);
      execGameCommand(
        "echo applied crosshair from: " +
          tags["username"] +
          " | crosshair commands were used"
      );
      console.log(
        "applied crosshair from: " + tags["username"] + " | crosshair commands were used"
      );

      setTimeout(
        () => execGameCommand(getCrosshair(config.crosshair)),
        60000
      );
    }
  });
}

function execGameCommand(command) {
  const commands = Array.isArray(command) ? command : [command];

  writeExecuteCfg(commands);
  triggerExecuteKey();
}

function writeExecuteCfg(commands) {
  const content = Array.isArray(commands) ? commands.join("\n") : String(commands);
  try {
    fs.writeFileSync(executeCfgPath, content + "\n", "utf8");
  } catch (err) {
    console.error(`Failed to write execute cfg to ${executeCfgPath}:`, err);
  }
}

function triggerExecuteKey() {
  const proc = spawn("xdotool", ["key", "--clearmodifiers", executeKey]);
  proc.on("error", (err) => {
    console.error("Failed to run xdotool:", err.message);
  });
}

const DICTIONARY = 'ABCDEFGHJKLMNOPQRSTUVWXYZabcdefhijkmnopqrstuvwxyz23456789';
const DICTIONARY_LENGTH = BigInt(DICTIONARY.length);
const SHARECODE_PATTERN = /^CSGO(-?[\w]{5}){5}$/;

function getCrosshair(message) {
  const trimmed = String(message).trim();
  const shareCodeMatch = trimmed.match(SHARECODE_PATTERN);
  if (shareCodeMatch) {
    const shareCode = shareCodeMatch[0];
    console.log("Decoding crosshair share code:", shareCode);
    const crosshair = decodeCrosshairShareCode(shareCode);
    const convars = crosshairToConVars(crosshair)
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean);
    console.log("Decoded crosshair commands:", convars);
    return convars;
  }

  return trimmed
    .split(/;|\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0 && line.toLowerCase().startsWith("cl_crosshair"));
}

function bytesToHex(bytes) {
  return Array.from(bytes, (byte) => {
    return ("0" + (byte & 0xff).toString(16)).slice(-2);
  }).join("");
}

function stringToBytes(str) {
  const bytes = [];
  for (let i = 0; i < str.length; i += 2) {
    bytes.push(parseInt(str.slice(i, i + 2), 16));
  }
  return bytes;
}

function int16ToBytes(number) {
  return [(number & 0x0000ff00) >> 8, number & 0x000000ff];
}

function uint8ToInt8(number) {
  return (number << 24) >> 24;
}

function sumArray(array) {
  return array.reduce((previousValue, value) => previousValue + value, 0);
}

function shareCodeToBytes(shareCode) {
  if (!shareCode.match(SHARECODE_PATTERN)) {
    throw new Error("Invalid share code");
  }

  const cleaned = shareCode.replace(/CSGO|-/g, '');
  const chars = Array.from(cleaned).reverse();
  let big = BigInt(0);
  for (let i = 0; i < chars.length; i++) {
    big = big * DICTIONARY_LENGTH + BigInt(DICTIONARY.indexOf(chars[i]));
  }

  const hex = big.toString(16).padStart(36, '0');
  return stringToBytes(hex);
}

function bytesToBigInt(bytes) {
  const hex = bytesToHex(bytes);
  return BigInt(`0x${hex}`);
}

function decodeCrosshairShareCode(shareCode) {
  const bytes = shareCodeToBytes(shareCode);
  const size = sumArray(bytes.slice(1)) % 256;
  if (bytes[0] !== size) {
    throw new Error('Invalid crosshair share code');
  }

  return {
    length: bytes[14] / 10,
    red: bytes[4],
    green: bytes[5],
    blue: bytes[6],
    gap: uint8ToInt8(bytes[2]) / 10,
    alphaEnabled: ((bytes[13] >> 4) & 4) === 4,
    alpha: bytes[7],
    outlineEnabled: (bytes[10] & 8) === 8,
    outline: bytes[3] / 2,
    color: bytes[10] & 7,
    thickness: bytes[12] / 10,
    centerDotEnabled: ((bytes[13] >> 4) & 1) === 1,
    splitDistance: bytes[8],
    fixedCrosshairGap: uint8ToInt8(bytes[9]) / 10,
    innerSplitAlpha: (bytes[10] >> 4) / 10,
    outerSplitAlpha: (bytes[11] & 0xf) / 10,
    splitSizeRatio: (bytes[11] >> 4) / 10,
    tStyleEnabled: ((bytes[13] >> 4) & 8) === 8,
    deployedWeaponGapEnabled: ((bytes[13] >> 4) & 2) === 2,
    style: (bytes[13] & 0xf) >> 1,
  };
}

function crosshairToConVars(crosshair) {
  return `cl_crosshair_drawoutline "${Number(crosshair.outlineEnabled)}"
cl_crosshair_dynamic_maxdist_splitratio "${crosshair.splitSizeRatio}"
cl_crosshair_dynamic_splitalpha_innermod "${crosshair.innerSplitAlpha}"
cl_crosshair_dynamic_splitalpha_outermod "${crosshair.outerSplitAlpha}"
cl_crosshair_dynamic_splitdist "${crosshair.splitDistance}"
cl_crosshair_outlinethickness "${crosshair.outline}"
cl_crosshair_t "${Number(crosshair.tStyleEnabled)}"
cl_crosshairalpha "${crosshair.alpha}"
cl_crosshaircolor "${crosshair.color}"
cl_crosshaircolor_b "${crosshair.blue}"
cl_crosshaircolor_g "${crosshair.green}"
cl_crosshaircolor_r "${crosshair.red}"
cl_crosshairdot "${Number(crosshair.centerDotEnabled)}"
cl_crosshairgap "${crosshair.gap}"
cl_crosshairgap_useweaponvalue "${Number(crosshair.deployedWeaponGapEnabled)}"
cl_crosshairsize "${crosshair.length}"
cl_crosshairstyle "${crosshair.style}"
cl_crosshairthickness "${crosshair.thickness}"
cl_crosshairusealpha "${Number(crosshair.alphaEnabled)}"
cl_fixedcrosshairgap "${crosshair.fixedCrosshairGap}"
`;
}

listen();

