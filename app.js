// ../src/repo/dist/channel.mjs
var CHANNEL_COUNT = 199;
var CTCSS_TONES = [
  67,
  69.3,
  71.9,
  74.4,
  77,
  79.7,
  82.5,
  85.4,
  88.5,
  91.5,
  94.8,
  97.4,
  100,
  103.5,
  107.2,
  110.9,
  114.8,
  118.8,
  123,
  127.3,
  131.8,
  136.5,
  141.3,
  146.2,
  151.4,
  156.7,
  159.8,
  162.2,
  165.5,
  167.9,
  171.3,
  173.8,
  177.3,
  179.9,
  183.5,
  186.2,
  189.9,
  192.8,
  196.6,
  199.5,
  203.5,
  206.5,
  210.7,
  218.1,
  225.7,
  229.1,
  233.6,
  241.8,
  250.3,
  254.1
];
var DCS_CODES = [
  23,
  25,
  26,
  31,
  32,
  36,
  43,
  47,
  51,
  53,
  54,
  65,
  71,
  72,
  73,
  74,
  114,
  115,
  116,
  122,
  125,
  131,
  132,
  134,
  143,
  145,
  152,
  155,
  156,
  162,
  165,
  172,
  174,
  205,
  212,
  223,
  225,
  226,
  243,
  244,
  245,
  246,
  251,
  252,
  255,
  261,
  263,
  265,
  266,
  271,
  274,
  306,
  311,
  315,
  325,
  331,
  332,
  343,
  346,
  351,
  356,
  364,
  365,
  371,
  411,
  412,
  413,
  423,
  431,
  432,
  445,
  446,
  452,
  454,
  455,
  462,
  464,
  465,
  466,
  503,
  506,
  516,
  523,
  526,
  532,
  546,
  565,
  606,
  612,
  624,
  627,
  631,
  632,
  654,
  662,
  664,
  703,
  712,
  723,
  731,
  732,
  734,
  743,
  754
].map((n) => String(n).padStart(3, "0"));
var PREFIX = 8;
var RECORD_SIZE = 16;
var NAME_OFFSET = 3392;
var USED_OFFSET = 6400;
var SCAN_OFFSET = 6432;
function checkNumber(n) {
  if (!Number.isInteger(n) || n < 1 || n > CHANNEL_COUNT) throw new RangeError("Channel must be 1\u2013199.");
}
function recordOffset(n) {
  checkNumber(n);
  return PREFIX + n * RECORD_SIZE;
}
function nameOffset(n) {
  checkNumber(n);
  return PREFIX + NAME_OFFSET + (n - 1) * 8;
}
function flag(image, offset, n) {
  const index = n - 1;
  return !!(image[PREFIX + offset + (index >> 3)] & 1 << (index & 7));
}
function setFlag(image, offset, n, value) {
  const index = n - 1, at = PREFIX + offset + (index >> 3), mask = 1 << (index & 7);
  image[at] = value ? image[at] | mask : image[at] & ~mask;
}
function decodeBcd(bytes) {
  let value = 0, place = 1;
  for (const byte of bytes) {
    const ones = byte & 15, tens = byte >> 4;
    if (ones > 9 || tens > 9) return null;
    value += (tens * 10 + ones) * place;
    place *= 100;
  }
  return value;
}
function encodeBcd(value, length) {
  const out = new Uint8Array(length);
  for (let i = 0; i < length; i++) {
    const pair = value % 100;
    out[i] = Math.floor(pair / 10) << 4 | pair % 10;
    value = Math.floor(value / 100);
  }
  if (value) throw new Error("Value is too large for the radio field.");
  return out;
}
function decodeFrequency(bytes) {
  if (bytes[0] === 255 || bytes.every((byte) => byte === 0)) return null;
  const tenHz = decodeBcd(bytes);
  return tenHz === null ? null : (tenHz / 1e5).toFixed(5);
}
function encodeFrequency(input, label = "Frequency") {
  const value = Number(String(input).trim());
  if (!Number.isFinite(value) || value < 18 || value > 600) throw new Error(`${label} must be between 18 and 600 MHz.`);
  const tenHz = Math.round(value * 1e5);
  if (Math.abs(value * 1e5 - tenHz) > 1e-3) throw new Error(`${label} must be a multiple of 10 Hz.`);
  return encodeBcd(tenHz, 4);
}
function decodeTone(bytes) {
  const [lo, hi] = bytes;
  if (lo === 255 && hi === 255 || lo === 0 && hi === 0) return { type: "off", value: "", polarity: "N" };
  const flags = hi & 192;
  if (flags === 128 || flags === 192) {
    const digits = [hi & 15, lo >> 4, lo & 15];
    if (digits.some((d) => d > 7)) return { type: "raw", value: [...bytes].map((b) => b.toString(16).padStart(2, "0")).join(""), polarity: "N" };
    return { type: "dcs", value: digits.join(""), polarity: flags === 192 ? "R" : "N" };
  }
  const tenthHz = decodeBcd(bytes);
  if (tenthHz === null || tenthHz < 500 || tenthHz > 3e3) return { type: "raw", value: [...bytes].map((b) => b.toString(16).padStart(2, "0")).join(""), polarity: "N" };
  return { type: "ctcss", value: (tenthHz / 10).toFixed(1), polarity: "N" };
}
function encodeTone(tone) {
  if (tone.type === "off") return Uint8Array.of(255, 255);
  if (tone.type === "ctcss") {
    const value = Number(tone.value);
    if (!CTCSS_TONES.some((n) => n.toFixed(1) === value.toFixed(1))) throw new Error(`Unsupported CTCSS tone: ${tone.value}.`);
    return encodeBcd(Math.round(value * 10), 2);
  }
  if (tone.type === "dcs") {
    const code = String(tone.value).padStart(3, "0");
    if (!DCS_CODES.includes(code)) throw new Error(`Unsupported DCS code: ${code}.`);
    const bytes = encodeBcd(Number(code), 2);
    bytes[1] |= tone.polarity === "R" ? 192 : 128;
    return bytes;
  }
  throw new Error("Select a supported tone mode.");
}
function toneKey(tone) {
  return `${tone.type}|${tone.value}|${tone.type === "dcs" ? tone.polarity : ""}`;
}
function readChannel(image, n) {
  const at = recordOffset(n), nameAt = nameOffset(n);
  const record = image.subarray(at, at + RECORD_SIZE);
  const nameBytes = image.subarray(nameAt, nameAt + 8);
  let end = nameBytes.findIndex((b) => b === 0 || b === 255);
  if (end < 0) end = 8;
  const name = String.fromCharCode(...nameBytes.subarray(0, end)).trimEnd();
  const rx = decodeFrequency(record.subarray(0, 4));
  const tx = decodeFrequency(record.subarray(4, 8));
  const narrow = !!(record[14] & 8), am = !!(record[15] & 1);
  return {
    n,
    name,
    rx,
    tx,
    valid: rx !== null,
    used: flag(image, USED_OFFSET, n),
    scan: flag(image, SCAN_OFFSET, n),
    rxTone: decodeTone(record.subarray(8, 10)),
    txTone: decodeTone(record.subarray(10, 12)),
    scramble: record[12],
    pttId: record[13] >> 6 & 3,
    hopping: !!(record[13] & 32),
    busyLock: !!(record[13] & 4),
    power: record[14] >> 4 & 3,
    mode: `${narrow ? "N" : ""}${am ? "AM" : "FM"}`,
    offsetDirection: record[14] & 3
  };
}
function writeChannel(image, n, form) {
  const current = readChannel(image, n);
  const rx = encodeFrequency(form.rx, "RX");
  const tx = String(form.tx).trim() ? encodeFrequency(form.tx, "TX") : Uint8Array.of(255, 255, 255, 255);
  const name = String(form.name ?? "").trim();
  if (!/^[\x20-\x7e]{0,8}$/.test(name)) throw new Error("Name must be 8 or fewer plain ASCII characters.");
  if (!["FM", "NFM", "AM", "NAM"].includes(form.mode)) throw new Error("Select a valid modulation/bandwidth.");
  const power = Number(form.power), pttId = Number(form.pttId), direction = Number(form.offsetDirection), scramble = Number(form.scramble);
  if (![0, 1, 2, 3].includes(power) || ![0, 1, 2, 3].includes(pttId) || ![0, 1, 2, 3].includes(direction) || !Number.isInteger(scramble) || scramble < 0 || scramble > 255) throw new Error("Invalid channel option.");
  const rxTone = !current.valid || toneKey(form.rxTone) !== toneKey(current.rxTone) ? encodeTone(form.rxTone) : null;
  const txTone = !current.valid || toneKey(form.txTone) !== toneKey(current.txTone) ? encodeTone(form.txTone) : null;
  const at = recordOffset(n), nameAt = nameOffset(n);
  const next = image.slice();
  if (!current.valid) next.fill(0, at, at + RECORD_SIZE);
  if (!current.valid || form.rx !== current.rx) next.set(rx, at);
  if (!current.valid || form.tx !== (current.tx ?? "")) next.set(tx, at + 4);
  if (!current.valid || name !== current.name) {
    next.fill(0, nameAt, nameAt + 8);
    for (let i = 0; i < name.length; i++) next[nameAt + i] = name.charCodeAt(i);
  }
  if (rxTone) next.set(rxTone, at + 8);
  if (txTone) next.set(txTone, at + 10);
  if (!current.valid || scramble !== current.scramble) next[at + 12] = scramble;
  next[at + 13] = next[at + 13] & ~228 | pttId << 6 | (form.hopping ? 32 : 0) | (form.busyLock ? 4 : 0);
  next[at + 14] = next[at + 14] & ~59 | power << 4 | (form.mode.startsWith("N") ? 8 : 0) | direction;
  next[at + 15] = next[at + 15] & ~1 | (form.mode.includes("AM") ? 1 : 0);
  setFlag(next, USED_OFFSET, n, !!form.used);
  setFlag(next, SCAN_OFFSET, n, !!form.scan);
  return next;
}
function clearChannel(image, n) {
  const next = image.slice(), at = recordOffset(n), nameAt = nameOffset(n);
  next.fill(255, at, at + RECORD_SIZE);
  next.fill(255, nameAt, nameAt + 8);
  setFlag(next, USED_OFFSET, n, false);
  setFlag(next, SCAN_OFFSET, n, false);
  return next;
}

// ../src/repo/dist/settings.mjs?v=20261126dualwatch
var opt = (labels, start = 0) => labels.map((label, i) => [start + i, label]);
var yesNo = [[0, "Off"], [1, "On"]];
var steps = opt(["2.5 kHz", "5 kHz", "6.25 kHz", "10 kHz", "12.5 kHz", "25 kHz", "50 kHz", "0.5 kHz", "8.33 kHz"]);
var colors = opt(["Blue", "Red", "Green", "Yellow", "Purple", "Orange", "Light blue", "Cyan", "Gray", "Dark blue", "Light green", "Brown", "Pink", "Bright red", "Green blue", "Light gray", "LG blue", "LB blue"]);
var shortButtons = opt(["None", "FM radio", "GNSS switch", "None (3)", "Tone", "Alarm", "Weather", "PTT2", "OD PTT"]);
var longButtons = opt(["None", "FM radio", "GNSS switch", "Cancel squelch", "Tone", "Alarm", "Weather"]);
var pfScan = [9, "Start Scan", "Toolbox RC14+"];
var pfShortButtons = [...shortButtons, pfScan];
var pfLongButtons = [...longButtons, pfScan];
var add = (section, id, label, offset, options, extra = {}) => ({ section, id, label, offset, type: "select", options, ...extra });
var bit = (section, id, label, offset, mask, shift = 0, options = yesNo) => add(section, id, label, offset, options, { mask, shift });
var num = (section, id, label, offset, min, max, extra = {}) => ({ section, id, label, offset, type: "number", min, max, ...extra });
var str = (section, id, label, offset, length, extra = {}) => ({ section, id, label, offset, type: "text", length, ...extra });
var SETTING_GROUPS = [
  "Radio",
  "VFO & scan",
  "Display & buttons",
  "Bluetooth",
  "SMS & Morse",
  "DTMF",
  "GNSS",
  "APRS identity",
  "APRS beacon",
  "APRS relay & routing"
];
var SETTINGS = [
  add("Radio", "squelch", "Squelch", 3249, opt(Array.from({ length: 10 }, (_, i) => String(i)))),
  bit("Radio", "voicePrompt", "Voice prompt", 3241, 1),
  bit("Radio", "keyLock", "Auto keypad lock", 3241, 16, 4),
  bit("Radio", "beep", "Key beep", 3241, 4, 2),
  bit("Radio", "txLight", "Display on TX", 3240, 128, 7),
  bit("Radio", "rxLight", "Display on RX", 3240, 64, 6),
  // Stock v1.0.38 reads partition 4, 0x0ca3 bit 2 into the live TDR flag.
  bit("Radio", "dualWatchEnabled", "Dual Watch", 3243, 4, 2),
  add("Radio", "voxGain", "VOX gain", 3247, opt(["Off", "1", "2", "3", "4", "5"]), { mask: 7, shift: 0 }),
  add("Radio", "voxDelay", "VOX delay", 3254, opt(["1 s", "2 s", "3 s"])),
  add("Radio", "backlight", "Backlight timer", 3253, opt(["Continuous", "5 s", "10 s", "15 s", "30 s"])),
  add("Radio", "brightness", "Display brightness", 3237, [[4, "Level 1"], [3, "Level 2"], [2, "Level 3"], [1, "Level 4"], [0, "Level 5"]]),
  add("Radio", "breathLed", "Breathing LED", 3255, opt(["Off", "5 s", "10 s", "15 s", "30 s"]), { mask: 112, shift: 4 }),
  add("Radio", "timeout", "TX timeout", 3250, opt(["Off", "30 s", "60 s", "90 s", "120 s", "150 s", "180 s", "210 s"])),
  add("Radio", "roger", "Roger beep", 3251, opt(["Off", "Tone 1", "Tone 2"]), { mask: 192, shift: 6 }),
  add("Radio", "alarm", "Alarm mode", 3255, opt(["Local", "TX alarm"]), { mask: 1, shift: 0 }),
  add("Radio", "repeaterTone", "Repeater tone", 3242, opt(["1000 Hz", "1450 Hz", "1750 Hz", "2100 Hz"]), { mask: 48, shift: 4 }),
  add("Radio", "micGain", "Microphone gain", 7976, opt(Array.from({ length: 10 }, (_, i) => String(i)))),
  add("Radio", "powerSave", "Battery saver", 3252, opt(["Off", "1:1", "1:2", "1:3", "1:4"])),
  bit("Radio", "tailClean", "Squelch tail elimination", 3247, 64, 6),
  bit("Radio", "talkAround", "Talk around", 12308, 1),
  add("Radio", "callCode", "Call code", 12309, opt(Array.from({ length: 8 }, (_, i) => String(i + 1)))),
  add("Radio", "pttDelay", "PTT delay", 12307, opt(Array.from({ length: 30 }, (_, i) => `${(i + 1) * 100} ms`)), { mask: 31, shift: 0 }),
  add("VFO & scan", "scanMode", "Scan resume", 3241, opt(["Time", "Carrier", "Stop"]), { mask: 192, shift: 6 }),
  add("VFO & scan", "scanHang", "Scan hang time", 7991, opt(Array.from({ length: 20 }, (_, i) => `${(i + 1) / 2} s`))),
  add("VFO & scan", "aMode", "VFO A mode", 3242, opt(["VFO", "VFO + channel", "Channel"]), { mask: 3, shift: 0 }),
  add("VFO & scan", "bMode", "VFO B mode", 3243, opt(["VFO", "VFO + channel", "Channel"]), { mask: 3, shift: 0 }),
  add("VFO & scan", "aStep", "VFO A step", 3248, steps, { mask: 240, shift: 4 }),
  add("VFO & scan", "bStep", "VFO B step", 3248, steps, { mask: 15, shift: 0 }),
  num("VFO & scan", "aChannel", "VFO A default channel", 3244, 1, 199),
  num("VFO & scan", "bChannel", "VFO B default channel", 3245, 1, 199),
  add("VFO & scan", "fmMode", "Broadcast FM mode", 3242, opt(["VFO", "Channel"]), { mask: 128, shift: 7 }),
  num("VFO & scan", "fmChannel", "Broadcast FM channel", 3246, 1, 25),
  bit("VFO & scan", "fmInterrupt", "Broadcast FM interrupt", 3242, 8, 3),
  num("VFO & scan", "rangerHigh", "Scan upper limit (MHz)", 7987, 0, 999, { type: "u16le" }),
  num("VFO & scan", "rangerLow", "Scan lower limit (MHz)", 7989, 0, 999, { type: "u16le" }),
  add("Display & buttons", "language", "Menu language", 7984, opt(["English", "Chinese", "Turkish", "Russian", "German", "Spanish", "Italian", "French", "Thai"])),
  add("Display & buttons", "display", "Display layout", 7985, opt(["Single", "Dual", "Classic"])),
  add("Display & buttons", "color", "Menu color", 7986, colors),
  add("Display & buttons", "aLabel", "VFO A label", 3242, opt(["Frequency + number", "Name + number"]), { mask: 4, shift: 2 }),
  add("Display & buttons", "bLabel", "VFO B label", 3243, opt(["Frequency + number", "Name + number"]), { mask: 16, shift: 4 }),
  add("Display & buttons", "powerOnType", "Power-on display", 3243, opt(["Voltage", "Message", "Picture"]), { mask: 192, shift: 6 }),
  str("Display & buttons", "powerLine1", "Power-on line 1", 7176, 16),
  str("Display & buttons", "powerLine2", "Power-on line 2", 7192, 16),
  str("Display & buttons", "powerLine3", "Power-on line 3", 7208, 16),
  add("Display & buttons", "topShort", "Top short press", 3224, shortButtons),
  add("Display & buttons", "pf1Short", "PF1 short press", 3225, pfShortButtons),
  add("Display & buttons", "pf2Short", "PF2 short press", 3226, pfShortButtons),
  add("Display & buttons", "topLong", "Top long press", 3227, longButtons),
  add("Display & buttons", "pf1Long", "PF1 long press", 3228, pfLongButtons),
  add("Display & buttons", "pf2Long", "PF2 long press", 3229, pfLongButtons),
  add("Bluetooth", "btOn", "Bluetooth extended mode", 7977, yesNo),
  add("Bluetooth", "btMode", "Bluetooth role", 7978, opt(["Receiver", "Emitter"])),
  add("Bluetooth", "btMic", "Bluetooth mic gain", 7979, opt(["Level 1", "Level 2", "Level 3", "Level 4", "Level 5"])),
  add("Bluetooth", "btSpeaker", "Bluetooth speaker gain", 7980, opt(["Level 1", "Level 2", "Level 3", "Level 4", "Level 5"])),
  add("Bluetooth", "odPtt", "OD PTT", 7981, opt(["OD", "OD + analog"])),
  add("Bluetooth", "odMode", "OD mode", 7982, opt(["Local", "Forward", "Full"])),
  add("SMS & Morse", "smsOn", "SMS", 12317, yesNo),
  add("SMS & Morse", "smsMode", "SMS transport", 12318, opt(["RF", "APRS"])),
  add("SMS & Morse", "smsFilter", "SMS RX filter", 12319, yesNo),
  bit("SMS & Morse", "morseOn", "Morse", 12330, 1),
  add("SMS & Morse", "morseTone", "Morse tone", 12330, opt(["500 Hz", "600 Hz", "700 Hz", "800 Hz", "1000 Hz"]), { mask: 240, shift: 4 }),
  add("SMS & Morse", "morseSpeed", "Morse speed", 12330, opt(["5 WPM", "8 WPM", "12 WPM", "18 WPM", "24 WPM"]), { mask: 14, shift: 1 }),
  add("SMS & Morse", "morseKey", "Morse key", 12331, opt(["Straight", "Iambic"]), { mask: 192, shift: 6 }),
  add("SMS & Morse", "morsePower", "Morse power", 12331, opt(["Low", "Mid", "High"]), { mask: 48, shift: 4 }),
  add("SMS & Morse", "morseThreshold", "Morse RX threshold", 12331, opt(["Weak", "Medium-weak", "Medium", "Medium-strong", "Strong"]), { mask: 15, shift: 0 }),
  bit("DTMF", "decode", "DTMF decode", 3232, 1),
  add("DTMF", "autoReset", "DTMF auto reset", 3233, opt(["Off", "5 s", "10 s", "15 s"]), { mask: 3, shift: 0 }),
  add("DTMF", "decodeResponse", "DTMF response", 3234, opt(["None", "Ring", "Reply", "Ring + reply"]), { mask: 3, shift: 0 }),
  add("DTMF", "dtmfSpeed", "DTMF speed", 3235, opt(Array.from({ length: 8 }, (_, i) => `${80 + i * 10} ms`)), { mask: 7, shift: 0 }),
  bit("DTMF", "sidetone", "DTMF sidetone", 3240, 2, 1),
  add("GNSS", "gnssOn", "GNSS", 12398, yesNo),
  add("GNSS", "positionFormat", "Coordinate format", 12399, opt(["Degrees", "Degrees + minutes", "Degrees + minutes + seconds"])),
  add("GNSS", "timeZone", "Time zone", 12400, opt(Array.from({ length: 25 }, (_, i) => `UTC${i - 12 >= 0 ? "+" : ""}${i - 12}`))),
  add("GNSS", "speedUnit", "Speed unit", 12401, opt(["km/h", "knots", "m/s"])),
  add("GNSS", "distanceUnit", "Distance unit", 12402, opt(["km", "nautical miles", "statute miles"])),
  add("GNSS", "altitudeUnit", "Altitude unit", 12403, opt(["meters", "feet"])),
  add("APRS identity", "aprsOn", "APRS", 12420, yesNo),
  add("APRS identity", "siteType", "Position source", 12419, opt(["Fixed coordinates", "GNSS"])),
  str("APRS identity", "call", "Callsign", 12421, 6, { pattern: "[A-Za-z0-9]{1,6}" }),
  add("APRS identity", "ssid", "SSID", 12427, opt(Array.from({ length: 16 }, (_, i) => String(i)))),
  add("APRS identity", "symbolTable", "Symbol table", 12428, [[47, "Primary /"], [92, "Alternate \\"]]),
  num("APRS identity", "symbol", "Symbol index", 12510, 0, 255),
  str("APRS identity", "customInfo", "Beacon comment", 12445, 64),
  add("APRS beacon", "micE", "Mic-E start", 12511, yesNo),
  add("APRS beacon", "micType", "Mic-E type", 12512, opt(["Off duty", "En route", "In service", "Returning", "Committed", "Special", "Priority", "Emergency"])),
  add("APRS beacon", "reportVoltage", "Report voltage", 12531, yesNo),
  add("APRS beacon", "reportSats", "Report satellites", 12532, yesNo),
  add("APRS beacon", "reportMileage", "Report mileage", 12533, yesNo),
  add("APRS beacon", "pttLink", "PTT beacon", 12534, yesNo),
  add("APRS beacon", "timedBeacon", "Timed beacon", 12535, yesNo),
  num("APRS beacon", "beaconInterval", "Beacon interval (seconds)", 12536, 1, 65534, { type: "u16le" }),
  str("APRS beacon", "route1", "Path 1", 12513, 8),
  add("APRS beacon", "route1Count", "Path 1 hops", 12521, opt(Array.from({ length: 10 }, (_, i) => String(i)))),
  str("APRS beacon", "route2", "Path 2", 12522, 8),
  add("APRS beacon", "route2Count", "Path 2 hops", 12530, opt(Array.from({ length: 10 }, (_, i) => String(i)))),
  add("APRS relay & routing", "forwardChannel", "Digipeater channel", 12538, opt(["A", "B", "A + B"])),
  add("APRS relay & routing", "digi1On", "Digipeater 1", 12539, yesNo),
  str("APRS relay & routing", "digi1Name", "Digipeater 1 alias", 12540, 8),
  add("APRS relay & routing", "digi2On", "Digipeater 2", 12548, yesNo),
  str("APRS relay & routing", "digi2Name", "Digipeater 2 alias", 12549, 8),
  add("APRS relay & routing", "forwardWait", "Forward delay", 12557, opt(Array.from({ length: 10 }, (_, i) => `${i} s`))),
  str("APRS relay & routing", "remotePassword", "Relay remote password", 12558, 8, { sensitive: true }),
  add("APRS relay & routing", "rxChannel", "APRS RX channel", 12566, opt(["Off", "A", "B"])),
  add("APRS relay & routing", "txChannel", "APRS TX channel", 12567, opt(["A locked", "B locked", "A auto", "B auto", "A + B"])),
  add("APRS relay & routing", "pttPriority", "PTT priority", 12568, opt(["Call", "APRS"])),
  add("APRS relay & routing", "rxPopup", "RX popup", 12571, yesNo)
];
function readSetting(image, setting) {
  const { offset, type, mask, shift = 0, length } = setting;
  if (!(image instanceof Uint8Array) || image.length < 12616) throw new Error("TD-H9 image is incomplete.");
  if (setting.id === "morseOn" && image[offset] === 255) return "0";
  if (setting.id.startsWith("morse") && image[offset] === 255) return "Uninitialized";
  if (type === "text") {
    const raw = image.slice(offset, offset + length);
    const end = raw.findIndex((b) => b === 0 || b === 255);
    const data = end < 0 ? raw : raw.slice(0, end);
    return [...data].every((b) => b >= 32 && b <= 126) ? String.fromCharCode(...data) : `Raw: ${[...raw].map((b) => b.toString(16).padStart(2, "0")).join("")}`;
  }
  const n = type === "u16le" ? image[offset] | image[offset + 1] << 8 : mask !== void 0 ? (image[offset] & mask) >> shift : image[offset];
  return String(n);
}
function writeSetting(image, setting, value) {
  const { offset, type, mask, shift = 0, length } = setting;
  const next = image.slice();
  if (value === readSetting(image, setting)) return next;
  if (setting.id === "morseOn" && image[offset] === 255 && value === "1") {
    next[offset] = 37;
    return next;
  }
  if (setting.id.startsWith("morse") && image[offset] === 255) throw new Error("This Morse setting is uninitialized on this radio image.");
  if (type === "text") {
    if (!/^[\x20-\x7e]*$/.test(value) || value.length > length || setting.pattern && value && !new RegExp(`^(?:${setting.pattern})$`).test(value)) throw new Error(`${setting.label}: use up to ${length} printable ASCII characters.`);
    next.fill(0, offset, offset + length);
    for (let i = 0; i < value.length; i++) next[offset + i] = value.charCodeAt(i);
    return next;
  }
  if (!/^\d+$/.test(value)) throw new Error(`${setting.label}: enter a whole number.`);
  const n = Number(value);
  if (type === "select" && !setting.options.some(([v]) => v === n)) throw new Error(`${setting.label}: choose a listed value.`);
  if (type === "number" || type === "u16le") {
    if (n < setting.min || n > setting.max) throw new Error(`${setting.label}: expected ${setting.min}\u2013${setting.max}.`);
  }
  if (type === "u16le") {
    next[offset] = n & 255;
    next[offset + 1] = n >> 8;
  } else if (mask !== void 0) next[offset] = next[offset] & ~mask | n << shift & mask;
  else next[offset] = n;
  return next;
}
function readFixedPosition(image) {
  const raw = image.slice(12404, 12418);
  if (raw.every((b) => b === 255)) return "Not configured in this image";
  const view = new DataView(image.buffer, image.byteOffset, image.byteLength);
  const longitude = view.getUint32(12404, false) / 1e6;
  const latitude = view.getUint32(12409, false) / 1e6;
  const westEast = String.fromCharCode(image[12408]);
  const northSouth = String.fromCharCode(image[12413]);
  if (!"EW".includes(westEast) || !"NS".includes(northSouth) || longitude > 180 || latitude > 90) return "Stored bytes are not a valid fixed position";
  const altitude = view.getInt32(12414, false) / 1e6;
  return `${latitude.toFixed(6)}\xB0 ${northSouth}, ${longitude.toFixed(6)}\xB0 ${westEast}, ${altitude.toFixed(1)} m`;
}

// ../src/repo/dist/settings-help.mjs?v=20261126dualwatch
var SETTING_HELP = Object.freeze({
  squelch: "Sets how strong a received signal must be before the speaker opens. Higher values mute more weak signals.",
  voicePrompt: "Turns spoken menu prompts on or off.",
  keyLock: "Automatically locks the keypad after inactivity to prevent accidental presses.",
  beep: "Plays a confirmation tone when a key is pressed.",
  txLight: "Lights the display while the radio is transmitting.",
  rxLight: "Lights the display while the radio is receiving.",
  dualWatchEnabled: "Controls whether the radio watches both VFOs.",
  voxGain: "Sets voice-activated transmit sensitivity. Off disables VOX.",
  voxDelay: "Sets how long VOX keeps transmitting after you stop speaking.",
  backlight: "Sets how long the display backlight stays on after activity.",
  brightness: "Adjusts the display backlight level.",
  breathLed: "Sets the interval for the breathing status light. Off disables it.",
  timeout: "Stops a continuous transmission after the selected time. Off removes this timer.",
  roger: "Selects the tone sent when you release push-to-talk. Off sends no tone.",
  alarm: "Chooses whether the alarm stays local or is transmitted over RF.",
  repeaterTone: "Selects the audible tone frequency available for repeater access.",
  micGain: "Adjusts microphone audio level before transmission.",
  powerSave: "Chooses the receiver sleep-to-awake ratio to reduce battery use.",
  tailClean: "Reduces the squelch noise heard at the end of a transmission.",
  talkAround: "Uses the receive frequency for direct calls instead of the programmed repeater transmit frequency.",
  callCode: "Selects the radio\u2019s stored call-code slot.",
  pttDelay: "Adds a delay after push-to-talk is pressed before audio or signaling begins.",
  scanMode: "Chooses when scanning resumes after it finds a signal: after a time, when the carrier ends, or never.",
  scanHang: "Sets how long scanning pauses on an active channel.",
  aMode: "Chooses whether VFO A shows frequency, channel, or both.",
  bMode: "Chooses whether VFO B shows frequency, channel, or both.",
  aStep: "Sets the frequency increment used when tuning VFO A.",
  bStep: "Sets the frequency increment used when tuning VFO B.",
  aChannel: "Selects the memory channel shown by default on VFO A.",
  bChannel: "Selects the memory channel shown by default on VFO B.",
  fmMode: "Chooses frequency or preset-channel mode for the broadcast FM receiver.",
  fmChannel: "Selects the broadcast FM preset channel.",
  fmInterrupt: "Allows radio traffic to interrupt broadcast FM audio.",
  rangerHigh: "Sets the upper frequency boundary for the radio\u2019s scan range, in MHz.",
  rangerLow: "Sets the lower frequency boundary for the radio\u2019s scan range, in MHz.",
  language: "Chooses the language used by the radio\u2019s menus.",
  display: "Chooses the main-screen layout.",
  color: "Chooses the radio menu\u2019s accent color.",
  aLabel: "Chooses whether VFO A shows a frequency or channel name beside its number.",
  bLabel: "Chooses whether VFO B shows a frequency or channel name beside its number.",
  powerOnType: "Chooses what the screen shows when the radio starts.",
  powerLine1: "First line of the custom power-on message.",
  powerLine2: "Second line of the custom power-on message.",
  powerLine3: "Third line of the custom power-on message.",
  topShort: "Assigns the action for a short press of the top programmable button.",
  pf1Short: "Assigns the action for a short press of PF1. Start Scan requires H9 Toolbox firmware v0.1.10-rc.14 or later.",
  pf2Short: "Assigns the action for a short press of PF2. Start Scan requires H9 Toolbox firmware v0.1.10-rc.14 or later.",
  topLong: "Assigns the action for a long press of the top programmable button.",
  pf1Long: "Assigns the action for a long press of PF1. Start Scan requires H9 Toolbox firmware v0.1.10-rc.14 or later. For a long press, choose a short-press action other than PTT2 or OD PTT on PF1.",
  pf2Long: "Assigns the action for a long press of PF2. Start Scan requires H9 Toolbox firmware v0.1.10-rc.14 or later. For a long press, choose a short-press action other than PTT2 or OD PTT on PF2.",
  btOn: "Turns the radio\u2019s extended Bluetooth mode on or off.",
  btMode: "Chooses whether the radio acts as a Bluetooth receiver or emitter.",
  btMic: "Adjusts microphone gain for Bluetooth audio.",
  btSpeaker: "Adjusts speaker gain for Bluetooth audio.",
  odPtt: "Chooses whether OD push-to-talk uses OD only or OD together with analog PTT.",
  odMode: "Selects the radio\u2019s OD routing mode: local, forward, or full.",
  smsOn: "Turns the radio\u2019s short-message feature on or off.",
  smsMode: "Chooses whether messages travel by radio RF or APRS.",
  smsFilter: "Filters received short messages when enabled.",
  morseOn: "Turns the radio\u2019s Morse feature on or off. Enabling it can initialize its other Morse values.",
  morseTone: "Sets the pitch of Morse tones in hertz.",
  morseSpeed: "Sets Morse sending speed in words per minute.",
  morseKey: "Chooses straight or iambic keying.",
  morsePower: "Sets transmit power used for Morse.",
  morseThreshold: "Sets how strong a received Morse signal must be for detection.",
  decode: "Enables decoding of received DTMF touch tones.",
  autoReset: "Sets when the DTMF decoder resets after activity.",
  decodeResponse: "Chooses the radio\u2019s response to a decoded DTMF call.",
  dtmfSpeed: "Sets the duration of each transmitted DTMF tone.",
  sidetone: "Plays transmitted DTMF tones through the local speaker.",
  gnssOn: "Turns satellite positioning on or off.",
  positionFormat: "Chooses how coordinates are displayed on the radio.",
  timeZone: "Sets the UTC offset used for displayed GNSS time.",
  speedUnit: "Chooses the unit shown for GNSS speed.",
  distanceUnit: "Chooses the unit shown for GNSS distance.",
  altitudeUnit: "Chooses the unit shown for GNSS altitude.",
  aprsOn: "Turns APRS features on or off. Beacon and relay settings can cause RF transmissions.",
  siteType: "Chooses fixed coordinates or live GNSS as the APRS position source.",
  call: "Your APRS callsign, without the numeric SSID. This is transmitted in APRS packets.",
  ssid: "The numeric APRS station suffix paired with your callsign.",
  symbolTable: "Chooses the primary or alternate APRS symbol set.",
  symbol: "Selects the APRS map symbol within the chosen symbol table.",
  customInfo: "Text included as the comment in transmitted APRS position beacons.",
  micE: "Enables Mic-E signaling at the start of a transmission.",
  micType: "Selects the Mic-E status code sent with a beacon.",
  reportVoltage: "Includes battery voltage in APRS reports.",
  reportSats: "Includes satellite count in APRS reports.",
  reportMileage: "Includes mileage in APRS reports.",
  pttLink: "Sends an APRS beacon when push-to-talk activity triggers it.",
  timedBeacon: "Sends APRS beacons on a timer when enabled.",
  beaconInterval: "Seconds between automatic APRS beacons when timed beaconing is on.",
  route1: "First APRS path entry used to route transmitted packets.",
  route1Count: "Hop count paired with the first APRS path entry.",
  route2: "Second APRS path entry used to route transmitted packets.",
  route2Count: "Hop count paired with the second APRS path entry.",
  forwardChannel: "Chooses radio side A, B, or both for APRS digipeater forwarding.",
  digi1On: "Enables the first APRS digipeater alias for relaying packets.",
  digi1Name: "First APRS digipeater alias recognized for relay.",
  digi2On: "Enables the second APRS digipeater alias for relaying packets.",
  digi2Name: "Second APRS digipeater alias recognized for relay.",
  forwardWait: "Delay before relaying an APRS packet.",
  remotePassword: "Password stored for relay remote control. Keep backups containing it private.",
  rxChannel: "Chooses which radio side receives APRS packets, or turns APRS reception off.",
  txChannel: "Chooses which radio side sends APRS packets and whether that side is locked or selected automatically.",
  pttPriority: "Chooses whether voice calls or APRS has priority for push-to-talk activity.",
  rxPopup: "Shows a screen popup when an APRS packet is received."
});

// ../src/repo/dist/channel-labels.mjs
var LONG_NAME_BYTES = 32;
function checkLongName(value, label = "Long name") {
  if (typeof value !== "string" || !/^[\x20-\x7e]{0,32}$/.test(value)) {
    throw new Error(`${label} must be at most 32 printable ASCII characters.`);
  }
  return value;
}
function longNameField(channel, longNames) {
  return longNames.has(channel) ? { longName: checkLongName(longNames.get(channel)) } : {};
}
function longNameChanges(baseline2, edited2, before, after) {
  const changes = [];
  for (let n = 1; n <= CHANNEL_COUNT; n++) {
    const hadChannel = readChannel(before, n).valid;
    const hasChannel = readChannel(after, n).valid;
    const known = baseline2?.has(n) ?? false;
    const previous = baseline2?.get(n) ?? "";
    const next = !hasChannel ? "" : edited2.get(n) ?? previous;
    const implicit = !known && hadChannel !== hasChannel && next === "";
    if (next !== previous || implicit || !known && hasChannel && edited2.has(n)) {
      changes.push({ channel: n, previous, next, implicit });
    }
  }
  return changes;
}
var HELLO = 16128;
var SELECT = 16160;
var DATA = 16192;
var MAGIC = [72, 57, 76, 78];
var VERSION = 1;
function statusBlock(bytes) {
  if (bytes.length !== LONG_NAME_BYTES || bytes[4] !== VERSION || !MAGIC.every((byte, index) => bytes[index] === byte)) return null;
  return { result: bytes[5], channel: bytes[6] };
}
async function readCloneCapabilities(radio) {
  const bytes = await radio.readBlock(HELLO);
  const longNames = !!statusBlock(bytes);
  return { longNames, sparseSerialWrites: longNames && !!(bytes[7] & 1) };
}
async function expectStatus(radio, channel) {
  const status2 = statusBlock(await radio.readBlock(HELLO));
  if (!status2 || status2.channel !== channel || status2.result !== 0) {
    throw new Error(`Channel ${channel}: radio rejected the long-name operation${status2?.result ? ` (status ${status2.result})` : ""}.`);
  }
}
async function selectChannel(radio, channel) {
  if (!Number.isInteger(channel) || channel < 1 || channel > CHANNEL_COUNT) {
    throw new Error(`Channel must be 1\u2013${CHANNEL_COUNT}.`);
  }
  const selector = new Uint8Array(LONG_NAME_BYTES);
  selector.set([...MAGIC, VERSION, channel]);
  await radio.writeBlock(SELECT, selector);
  await expectStatus(radio, channel);
}
function decodeLongName(bytes) {
  if (bytes.length !== LONG_NAME_BYTES) throw new Error("Incomplete channel long-name reply.");
  const zero = bytes.indexOf(0);
  const end = zero < 0 ? bytes.length : zero;
  if (zero >= 0 && bytes.subarray(zero).some((value) => value !== 0)) {
    throw new Error("Invalid channel long-name padding.");
  }
  return checkLongName(String.fromCharCode(...bytes.subarray(0, end)));
}
async function readLongName(radio, channel) {
  await selectChannel(radio, channel);
  const name = decodeLongName(await radio.readBlock(DATA));
  await expectStatus(radio, channel);
  return name;
}
async function writeLongName(radio, channel, value) {
  const name = checkLongName(value);
  const data = new Uint8Array(LONG_NAME_BYTES);
  data.set(Array.from(name, (character) => character.charCodeAt(0)));
  await selectChannel(radio, channel);
  await radio.writeBlock(DATA, data);
  await expectStatus(radio, channel);
  const verified = decodeLongName(await radio.readBlock(DATA));
  await expectStatus(radio, channel);
  if (verified !== name) throw new Error(`Channel ${channel}: long-name readback differs.`);
}

// ../src/repo/dist/portable.mjs?v=20261126dualwatch
var PORTABLE_FORMAT = "td-h9-web-programmer";
var PORTABLE_VERSION = 2;
var ARCHIVE_VERSION = 1;
var MEMORY_BLOCK_SIZE = 32;
var MEMORY_SIZE = 12608;
var IMAGE_SIZE = MEMORY_SIZE + 8;
var identity = [84, 68, 72, 57, 255, 255, 255];
var modes = { 78: "Normal", 72: "HAM", 71: "GMRS" };
function validImage(image) {
  if (!(image instanceof Uint8Array) || image.length !== IMAGE_SIZE || !identity.every((byte, i) => image[i] === byte) || !modes[image[7]]) {
    throw new Error("Expected a complete TD-H9 Normal, HAM, or GMRS image.");
  }
}
function toHex(bytes) {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}
function fromHex(value, expectedLength, label) {
  if (typeof value !== "string" || value.length !== expectedLength * 2 || !/^[0-9a-f]+$/i.test(value)) throw new Error(`${label} must be ${expectedLength} bytes of hex.`);
  return Uint8Array.from({ length: expectedLength }, (_, i) => Number.parseInt(value.slice(i * 2, i * 2 + 2), 16));
}
function visibleSetting(image, setting) {
  const raw = readSetting(image, setting);
  if (setting.type !== "select" || raw === "Uninitialized") return setting.type === "number" || setting.type === "u16le" ? Number(raw) : raw;
  const option = setting.options.find(([n]) => String(n) === raw);
  return option ? option[1] : `Unknown (${raw})`;
}
function inputSetting(image, setting, value) {
  if (setting.type !== "select") return String(value);
  const option = setting.options.find(([n, label]) => label === value || String(n) === String(value));
  if (!option) throw new Error(`${setting.label}: choose a documented option.`);
  return String(option[0]);
}
function portableChannel(channel) {
  const { valid, ...fields } = channel;
  return { ...fields, tx: fields.tx ?? "" };
}
function exportPortable(baseImage, workingImage = baseImage, { archive = false, longNames = /* @__PURE__ */ new Map(), baseLongNames = null } = {}) {
  validImage(baseImage);
  validImage(workingImage);
  if (baseImage[7] !== workingImage[7]) throw new Error("The backup and edited image have different radio modes.");
  const channels = [];
  for (let n = 1; n <= CHANNEL_COUNT; n++) {
    const channel = readChannel(workingImage, n);
    if (channel.valid) channels.push({ ...portableChannel(channel), ...longNameField(n, longNames) });
    else if (readChannel(baseImage, n).valid) channels.push({ n, clear: true });
  }
  const settings = {};
  for (const group of SETTING_GROUPS) {
    settings[group] = {};
    for (const setting of SETTINGS.filter((s) => s.section === group)) settings[group][setting.id] = visibleSetting(workingImage, setting);
  }
  const document2 = {
    format: PORTABLE_FORMAT,
    formatVersion: archive ? ARCHIVE_VERSION : PORTABLE_VERSION,
    model: "TD-H9",
    mode: modes[baseImage[7]],
    kind: archive ? "lossless-archive" : "configuration",
    note: archive ? "This archive includes every original image byte. Edit channels and settings; removed channel entries leave their original bytes unchanged." : 'This is a readable configuration. Read the destination radio or open its .img backup before importing. Channel entries merge into that image; omitted channels remain unchanged. Use {"n": 1, "clear": true} to clear a channel.',
    channels,
    settings
  };
  if (archive) {
    const memoryBlocks = [];
    for (let offset = 8; offset < IMAGE_SIZE; offset += MEMORY_BLOCK_SIZE) memoryBlocks.push(toHex(baseImage.subarray(offset, offset + MEMORY_BLOCK_SIZE)));
    document2.identityHex = toHex(baseImage.subarray(0, 8));
    document2.memoryBlocks = memoryBlocks;
    if (baseLongNames !== null) {
      document2.originalLongNames = [...baseLongNames].map(([n, longName]) => ({ n, longName: checkLongName(longName) }));
    }
  }
  return document2;
}
function importPortable(data, baseImage = null, existingLongNames = /* @__PURE__ */ new Map()) {
  if (!data || typeof data !== "object" || data.format !== PORTABLE_FORMAT || ![ARCHIVE_VERSION, PORTABLE_VERSION].includes(data.formatVersion) || data.model !== "TD-H9") throw new Error("Unsupported TD-H9 JSON format or version.");
  let original;
  if (data.formatVersion === ARCHIVE_VERSION) {
    original = readArchiveImage(data);
  } else {
    if (!baseImage) throw new Error("Read the destination radio or open its .img backup before importing configuration JSON.");
    validImage(baseImage);
    original = baseImage.slice();
  }
  if (data.mode !== modes[original[7]]) throw new Error("JSON mode does not match the loaded radio image.");
  if (!Array.isArray(data.channels) || !data.settings || typeof data.settings !== "object") throw new Error("JSON is missing channels or settings.");
  let baselineLongNames2 = null;
  const archive = data.formatVersion === ARCHIVE_VERSION;
  if (archive && Object.hasOwn(data, "originalLongNames")) {
    if (!Array.isArray(data.originalLongNames)) throw new Error("Original long names must be an array.");
    baselineLongNames2 = /* @__PURE__ */ new Map();
    for (const entry of data.originalLongNames) {
      if (!entry || !Number.isInteger(entry.n) || entry.n < 1 || entry.n > CHANNEL_COUNT || baselineLongNames2.has(entry.n)) {
        throw new Error("JSON has an invalid or duplicate original long name channel.");
      }
      baselineLongNames2.set(entry.n, checkLongName(entry.longName));
    }
  }
  const longNames = new Map(archive ? baselineLongNames2 ?? [] : existingLongNames);
  let edited2 = original.slice();
  const seen = /* @__PURE__ */ new Set();
  for (const channel of data.channels) {
    if (!channel || !Number.isInteger(channel.n) || channel.n < 1 || channel.n > CHANNEL_COUNT || seen.has(channel.n)) throw new Error("JSON has an invalid or duplicate channel number.");
    seen.add(channel.n);
    if (channel.clear === true) {
      edited2 = clearChannel(edited2, channel.n);
      longNames.set(channel.n, "");
      continue;
    }
    const { longName, ...nativeChannel } = channel;
    if (Object.hasOwn(channel, "longName")) longNames.set(channel.n, checkLongName(longName));
    const current = readChannel(edited2, channel.n);
    if (JSON.stringify(portableChannel(current)) === JSON.stringify(nativeChannel)) continue;
    edited2 = writeChannel(edited2, channel.n, channel);
  }
  for (const setting of SETTINGS) {
    const group = data.settings[setting.section];
    if (!group || !Object.hasOwn(group, setting.id)) continue;
    const wanted = group[setting.id];
    if (wanted === "Uninitialized" || typeof wanted === "string" && (/^Unknown \(/.test(wanted) || wanted.startsWith("Raw: "))) continue;
    if (wanted === visibleSetting(edited2, setting)) continue;
    edited2 = writeSetting(edited2, setting, inputSetting(edited2, setting, wanted));
  }
  return { original, edited: edited2, baselineLongNames: baselineLongNames2, longNames };
}
function readArchiveImage(data) {
  if (!Array.isArray(data.memoryBlocks) || data.memoryBlocks.length !== MEMORY_SIZE / MEMORY_BLOCK_SIZE) throw new Error("JSON must contain every 32-byte memory block.");
  const original = new Uint8Array(IMAGE_SIZE);
  original.set(fromHex(data.identityHex, 8, "identityHex"));
  for (let i = 0; i < data.memoryBlocks.length; i++) original.set(fromHex(data.memoryBlocks[i], MEMORY_BLOCK_SIZE, `memoryBlocks[${i}]`), 8 + i * MEMORY_BLOCK_SIZE);
  validImage(original);
  return original;
}

// ../src/repo/dist/channel-plan.mjs
var BANDS = [
  { name: "2 m", low: 144, high: 148, offset: 0.6 },
  { name: "1.25 m", low: 222, high: 225, offset: 1.6 },
  { name: "70 cm", low: 420, high: 450, offset: 5 }
];
function parseMHz(value) {
  const text = String(value).trim();
  if (!/^\d{2,3}(?:\.\d{1,5})?$/.test(text)) return null;
  const mhz2 = Number(text);
  return Number.isFinite(mhz2) && mhz2 >= 18 && mhz2 <= 600 ? mhz2 : null;
}
function formatMHz(value) {
  return value.toFixed(5);
}
function standardOffset(mhz2) {
  return BANDS.find((b) => mhz2 >= b.low && mhz2 <= b.high) ?? null;
}
function suggestedDirection(mhz2) {
  if (mhz2 >= 145.2 && mhz2 <= 145.5) return 1;
  if (mhz2 >= 146.61 && mhz2 <= 146.97) return 1;
  if (mhz2 >= 147 && mhz2 <= 147.39) return 2;
  if (mhz2 >= 223.85 && mhz2 <= 224.98) return 1;
  return 0;
}
function planTransmit(rxInput, { direction = 0, autoDirection = false, customShift: customShift2 = null } = {}) {
  const rx = parseMHz(rxInput);
  if (rx === null) return null;
  const choice = autoDirection ? suggestedDirection(rx) : Number(direction);
  const band = standardOffset(rx);
  if (choice === 0 || choice === 3) {
    if (customShift2 !== null) {
      const tx2 = rx + customShift2;
      if (tx2 < 18 || tx2 > 600) return { direction: choice, tx: null, message: "Custom TX split would be out of range. Enter TX manually." };
      return { direction: choice, tx: formatMHz(tx2), message: `Custom split kept (${customShift2 >= 0 ? "+" : ""}${customShift2.toFixed(5)} MHz).` };
    }
    if (rx >= 442 && rx <= 450 && autoDirection) return { direction: 0, tx: formatMHz(rx), message: "70 cm repeater direction varies locally. Choose + or \u2212 from the repeater listing." };
    return { direction: choice, tx: formatMHz(rx), message: "Simplex: TX follows RX." };
  }
  if (choice !== 1 && choice !== 2) return null;
  if (!band) return { direction: choice, tx: null, message: "No standard repeater offset for this band. Enter TX manually." };
  const shift = customShift2 !== null ? customShift2 : choice === 1 ? -band.offset : band.offset;
  const tx = rx + shift;
  if (tx < band.low || tx > band.high) return { direction: choice, tx: null, message: `${band.name} TX would leave the amateur band. Check the direction or enter TX manually.` };
  if (customShift2 !== null) return { direction: choice, tx: formatMHz(tx), message: `Custom ${band.name} split (${shift >= 0 ? "+" : ""}${shift.toFixed(5)} MHz) follows RX.` };
  const inferred = autoDirection && choice !== Number(direction);
  return { direction: choice, tx: formatMHz(tx), message: `${band.name} ${choice === 1 ? "\u2212" : "+"}${band.offset} MHz${inferred ? " suggested from the US output range" : ""}. Verify the repeater listing.` };
}

// ../src/repo/dist/channels-file.mjs
var CHANNELS_FORMAT = "td-h9-channels";
var CHANNELS_VERSION = 1;
var IMAGE_SIZE2 = 12616;
var modeNames = { 78: "Normal", 72: "HAM", 71: "GMRS" };
function checkImage(image) {
  if (!(image instanceof Uint8Array) || image.length !== IMAGE_SIZE2 || ![84, 68, 72, 57, 255, 255, 255].every((b, i) => image[i] === b) || !modeNames[image[7]]) {
    throw new Error("Load a TD-H9 image before working with channels.");
  }
}
function channelData(channel) {
  const { valid, ...data } = channel;
  return { ...data, tx: data.tx ?? "" };
}
function exportChannels(image, longNames = /* @__PURE__ */ new Map()) {
  checkImage(image);
  const channels = [];
  for (let n = 1; n <= CHANNEL_COUNT; n++) {
    const channel = readChannel(image, n);
    if (channel.valid) channels.push({ ...channelData(channel), ...longNameField(n, longNames) });
  }
  return { format: CHANNELS_FORMAT, formatVersion: CHANNELS_VERSION, model: "TD-H9", mode: modeNames[image[7]], replaceAll: false, channels };
}
function sameChannelData(current, entry) {
  const { longName, ...nativeEntry } = entry;
  return JSON.stringify(channelData(current)) === JSON.stringify(nativeEntry);
}
function inspectChannelImport(image, document2, longNames = /* @__PURE__ */ new Map()) {
  checkImage(image);
  if (!document2 || document2.format !== CHANNELS_FORMAT || document2.formatVersion !== CHANNELS_VERSION || document2.model !== "TD-H9" || document2.mode !== modeNames[image[7]] || !Array.isArray(document2.channels)) {
    throw new Error("Expected TD-H9 channel data for the same radio mode.");
  }
  const seen = /* @__PURE__ */ new Set(), conflicts = [], additions = [], removals = [], unchanged = [];
  for (const entry of document2.channels) {
    if (!entry || !Number.isInteger(entry.n) || entry.n < 1 || entry.n > CHANNEL_COUNT || seen.has(entry.n)) throw new Error("Channels file has an invalid or duplicate channel number.");
    seen.add(entry.n);
    if (Object.hasOwn(entry, "longName")) checkLongName(entry.longName, `Channel ${entry.n} long name`);
    const current = readChannel(image, entry.n);
    if (entry.clear === true) {
      if (current.valid) removals.push(entry.n);
      else unchanged.push(entry.n);
    } else if (!current.valid) additions.push(entry.n);
    else if (sameChannelData(current, entry) && (!Object.hasOwn(entry, "longName") || checkLongName(entry.longName) === (longNames.get(entry.n) ?? ""))) unchanged.push(entry.n);
    else conflicts.push(entry.n);
  }
  if (document2.replaceAll === true) {
    for (let n = 1; n <= CHANNEL_COUNT; n++) if (!seen.has(n) && readChannel(image, n).valid) removals.push(n);
  }
  return { conflicts, additions, removals, unchanged };
}
function importChannels(image, document2, longNames = /* @__PURE__ */ new Map()) {
  const plan = inspectChannelImport(image, document2, longNames);
  let next = image.slice();
  const nextNames = new Map(longNames);
  for (const n of plan.removals) {
    next = clearChannel(next, n);
    nextNames.set(n, "");
  }
  for (const entry of document2.channels) {
    if (entry.clear === true) {
      nextNames.set(entry.n, "");
      continue;
    }
    if (Object.hasOwn(entry, "longName")) nextNames.set(entry.n, checkLongName(entry.longName));
    const current = readChannel(image, entry.n);
    if (current.valid && sameChannelData(current, entry)) continue;
    if (current.valid) next = clearChannel(next, entry.n);
    next = writeChannel(next, entry.n, entry);
  }
  return { image: next, longNames: nextNames, ...plan };
}

// ../src/repo/dist/channel-share-codec.mjs
var CHANNEL_SHARE_VERSION = 1;
var CHANNEL_SHARE_MAX_SLOTS = CHANNEL_COUNT;
var CHANNEL_SHARE_MAX_PAYLOAD_LENGTH = 49152;
var MAX_GZIP_BYTES = CHANNEL_SHARE_MAX_PAYLOAD_LENGTH * 3 / 4;
var MAX_JSON_BYTES = 36e3;
var MAX_FREQUENCY = 99999999;
var RADIO_MODES = ["Normal", "HAM", "GMRS"];
var CHANNEL_MODES = ["FM", "NFM", "AM", "NAM"];
var TX_OFF = null;
var DCS_NORMAL = 4096;
var DCS_REVERSE = 8192;
var RAW_TONE = 65536;
function invalid() {
  return new Error("Invalid channel share data.");
}
function tooLarge() {
  return new Error("Channel share data exceeds the size limit.");
}
function inRange(value, min, max) {
  return Number.isInteger(value) && value >= min && value <= max;
}
function validName(name) {
  return typeof name === "string" && name.length <= 8 && !/[^\x01-\xfe]/.test(name);
}
function frequencyUnits(value) {
  if (typeof value !== "string" || !/^\d{1,3}\.\d{5}$/.test(value)) throw invalid();
  const units = Number(value.replace(".", ""));
  if (!inRange(units, 1, MAX_FREQUENCY) || frequencyLabel(units) !== value) throw invalid();
  return units;
}
function frequencyLabel(units) {
  return (units / 1e5).toFixed(5);
}
function packTone(tone) {
  if (!tone || typeof tone.value !== "string") throw invalid();
  if (tone.type === "dcs" && tone.value.length === 3 && /^[0-7]{3}$/.test(tone.value) && ["N", "R"].includes(tone.polarity)) {
    return (tone.polarity === "R" ? DCS_REVERSE : DCS_NORMAL) + Number.parseInt(tone.value, 8);
  }
  if (tone.polarity === "N") {
    if (tone.type === "off" && tone.value === "") return 0;
    if (tone.type === "ctcss" && /^\d{2,3}\.\d$/.test(tone.value)) {
      const value = Number(tone.value.replace(".", ""));
      if (inRange(value, 500, 3e3) && (value / 10).toFixed(1) === tone.value) return value;
    }
    if (tone.type === "raw" && tone.value.length === 4 && /^[0-9a-f]{4}$/.test(tone.value)) return RAW_TONE + Number.parseInt(tone.value, 16);
  }
  throw invalid();
}
function unpackTone(value) {
  if (value === 0) return { type: "off", value: "", polarity: "N" };
  if (inRange(value, 500, 3e3)) return { type: "ctcss", value: (value / 10).toFixed(1), polarity: "N" };
  if (inRange(value, DCS_NORMAL, DCS_NORMAL + 511) || inRange(value, DCS_REVERSE, DCS_REVERSE + 511)) {
    return { type: "dcs", value: (value & 511).toString(8).padStart(3, "0"), polarity: value >= DCS_REVERSE ? "R" : "N" };
  }
  if (inRange(value, RAW_TONE, RAW_TONE + 65535)) {
    return { type: "raw", value: (value - RAW_TONE).toString(16).padStart(4, "0"), polarity: "N" };
  }
  throw invalid();
}
function checkSlot(n, seen) {
  if (!inRange(n, 1, CHANNEL_SHARE_MAX_SLOTS) || seen.has(n)) throw invalid();
  seen.add(n);
}
function packDocument(document2) {
  const radioMode = RADIO_MODES.indexOf(document2?.mode);
  if (!document2 || document2.format !== CHANNELS_FORMAT || document2.formatVersion !== CHANNELS_VERSION || document2.model !== "TD-H9" || radioMode < 0 || document2.replaceAll !== false || !Array.isArray(document2.channels) || document2.channels.length > CHANNEL_SHARE_MAX_SLOTS) throw invalid();
  const seen = /* @__PURE__ */ new Set();
  let previous = 0;
  const rows = Array.from(document2.channels, (channel) => {
    if (!channel || channel.clear || !validName(channel.name)) throw invalid();
    const { n, name, used, scan, hopping, busyLock, power, pttId, offsetDirection, scramble } = channel;
    checkSlot(n, seen);
    const mode = CHANNEL_MODES.indexOf(channel.mode);
    if ([used, scan, hopping, busyLock].some((value) => typeof value !== "boolean") || [power, pttId, offsetDirection].some((value) => !inRange(value, 0, 3)) || !inRange(scramble, 0, 255) || mode < 0) throw invalid();
    const options = Number(used) | Number(scan) << 1 | Number(hopping) << 2 | Number(busyLock) << 3 | power << 4 | pttId << 6 | offsetDirection << 8 | mode << 10;
    const rx = frequencyUnits(channel.rx);
    const tx = channel.tx === "" ? TX_OFF : frequencyUnits(channel.tx) - rx;
    const row = [n - previous, name, rx, tx, options, scramble, packTone(channel.rxTone), packTone(channel.txTone)];
    if (Object.hasOwn(channel, "longName")) row.push(checkLongName(channel.longName));
    previous = n;
    return row;
  });
  return [CHANNEL_SHARE_VERSION, radioMode, rows];
}
function unpackDocument(value) {
  if (!Array.isArray(value) || value.length !== 3) throw invalid();
  const [version, radioMode, rows] = value;
  if (version !== CHANNEL_SHARE_VERSION) throw new Error("Unsupported channel share version.");
  if (!inRange(radioMode, 0, RADIO_MODES.length - 1) || !Array.isArray(rows) || rows.length > CHANNEL_SHARE_MAX_SLOTS) throw invalid();
  const seen = /* @__PURE__ */ new Set();
  let previous = 0;
  const channels = rows.map((row) => {
    if (!Array.isArray(row) || row.length !== 8 && row.length !== 9) throw invalid();
    const [slotDelta, name, rx, txDelta, options, scramble, rxTone, txTone, longName] = row;
    if (!inRange(slotDelta, -CHANNEL_SHARE_MAX_SLOTS, CHANNEL_SHARE_MAX_SLOTS) || !validName(name) || !inRange(rx, 1, MAX_FREQUENCY) || !inRange(options, 0, 4095) || !inRange(scramble, 0, 255) || txDelta !== TX_OFF && (!Number.isInteger(txDelta) || !inRange(rx + txDelta, 1, MAX_FREQUENCY))) throw invalid();
    const n = previous + slotDelta;
    checkSlot(n, seen);
    previous = n;
    const channel = {
      n,
      name,
      rx: frequencyLabel(rx),
      tx: txDelta === TX_OFF ? "" : frequencyLabel(rx + txDelta),
      used: !!(options & 1),
      scan: !!(options & 2),
      rxTone: unpackTone(rxTone),
      txTone: unpackTone(txTone),
      scramble,
      pttId: options >> 6 & 3,
      hopping: !!(options & 4),
      busyLock: !!(options & 8),
      power: options >> 4 & 3,
      mode: CHANNEL_MODES[options >> 10 & 3],
      offsetDirection: options >> 8 & 3
    };
    if (row.length === 9) channel.longName = checkLongName(longName);
    return channel;
  });
  return {
    format: CHANNELS_FORMAT,
    formatVersion: CHANNELS_VERSION,
    model: "TD-H9",
    mode: RADIO_MODES[radioMode],
    replaceAll: false,
    channels
  };
}
function toBase64Url(bytes) {
  let binary = "";
  for (let start = 0; start < bytes.length; start += 8192) {
    binary += String.fromCharCode(...bytes.subarray(start, start + 8192));
  }
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}
function fromBase64Url(payload) {
  if (typeof payload !== "string" || !payload.length) throw invalid();
  if (payload.length > CHANNEL_SHARE_MAX_PAYLOAD_LENGTH) throw tooLarge();
  if (payload.length % 4 === 1 || /[^A-Za-z0-9_-]/.test(payload)) throw invalid();
  const bytes = Uint8Array.from(atob(payload.replace(/-/g, "+").replace(/_/g, "/")), (code) => code.charCodeAt(0));
  if (toBase64Url(bytes) !== payload) throw invalid();
  return bytes;
}
async function transform(bytes, stream, limit) {
  let offset = 0;
  const source = new ReadableStream({ pull(controller) {
    const end = Math.min(offset + 256, bytes.length);
    if (end > offset) controller.enqueue(bytes.subarray(offset, end));
    offset = end;
    if (offset === bytes.length) controller.close();
  } });
  const reader = source.pipeThrough(stream).getReader();
  const chunks = [];
  let length = 0;
  try {
    for (; ; ) {
      const { value, done } = await reader.read();
      if (done) break;
      if (value.length > limit - length) {
        await reader.cancel().catch(() => {
        });
        throw tooLarge();
      }
      length += value.length;
      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }
  const output = new Uint8Array(length);
  offset = 0;
  for (const chunk of chunks) {
    output.set(chunk, offset);
    offset += chunk.length;
  }
  return output;
}
async function encodeChannelShare(document2) {
  const json = new TextEncoder().encode(JSON.stringify(packDocument(document2)));
  if (json.length > MAX_JSON_BYTES) throw tooLarge();
  if (typeof CompressionStream !== "function") throw new Error("This browser cannot compress channel shares.");
  return toBase64Url(await transform(json, new CompressionStream("gzip"), MAX_GZIP_BYTES));
}
async function decodeChannelShare(payload) {
  const bytes = fromBase64Url(payload);
  if (bytes[0] !== 31 || bytes[1] !== 139 || bytes[2] !== 8) throw invalid();
  if (typeof DecompressionStream !== "function") throw new Error("This browser cannot open compressed channel shares.");
  let json;
  try {
    json = await transform(bytes, new DecompressionStream("gzip"), MAX_JSON_BYTES);
  } catch (error) {
    if (error instanceof TypeError) throw invalid();
    throw error;
  }
  let value;
  try {
    value = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(json));
  } catch {
    throw invalid();
  }
  return unpackDocument(value);
}

// ../src/repo/dist/gmrs-preset.mjs?v=gmrs-simplex
var CHANNEL_STEP = 2500;
var REPEATER_SHIFT = 5e5;
var GROUPS = [
  { first: 1, count: 7, base: 46256250, suffix: 1 },
  { first: 8, count: 7, base: 46756250, suffix: 8 },
  { first: 15, count: 8, base: 46255e3, suffix: 15 },
  { first: 23, count: 8, base: 46255e3, suffix: 15, repeater: true }
];
function mhz(tenHz) {
  return (tenHz / 1e5).toFixed(5);
}
function gmrsPreset() {
  const channels = GROUPS.flatMap(({ first, count, base, suffix, repeater = false }) => Array.from({ length: count }, (_, offset) => {
    const rx = base + CHANNEL_STEP * offset;
    const name = `${repeater ? "RPT" : "GMRS"}${String(suffix + offset).padStart(2, "0")}`;
    const off = { type: "off", value: "", polarity: "N" };
    return {
      n: first + offset,
      name,
      rx: mhz(rx),
      tx: mhz(rx + (repeater ? REPEATER_SHIFT : 0)),
      used: true,
      scan: true,
      rxTone: off,
      txTone: off,
      scramble: 0,
      pttId: 0,
      hopping: false,
      busyLock: false,
      power: 0,
      mode: "NFM",
      offsetDirection: repeater ? 2 : 0
    };
  }));
  return {
    format: CHANNELS_FORMAT,
    formatVersion: CHANNELS_VERSION,
    model: "TD-H9",
    mode: "GMRS",
    replaceAll: false,
    channels
  };
}

// ../src/repo/dist/channel-share.mjs?v=gmrs-simplex
var SHORT_PART = /^[A-Za-z0-9_-]{22}$/;
var SERIALIZED = /^[A-Za-z0-9_-]+$/;
var NONCE_BYTES = 12;
var TAG_BYTES = 16;
var MAX_CIPHERTEXT = CHANNEL_SHARE_MAX_PAYLOAD_LENGTH + 40;
function shareBytes(text) {
  return Uint8Array.from(atob(text.replaceAll("-", "+").replaceAll("_", "/")), (char) => char.charCodeAt(0));
}
function shareText(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replaceAll("+", "-").replaceAll("/", "_").replace(/=+$/, "");
}
async function encryptShare(payload) {
  const secret = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(NONCE_BYTES));
  const key = await crypto.subtle.importKey("raw", secret, "AES-GCM", false, ["encrypt"]);
  const ciphertext = new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv }, key, shareBytes(payload)));
  const packet = new Uint8Array(iv.length + ciphertext.length);
  packet.set(iv);
  packet.set(ciphertext, iv.length);
  return { key: shareText(secret), payload: shareText(packet) };
}
async function decryptShare(payload, secret) {
  try {
    const packet = shareBytes(payload);
    if (packet.length <= NONCE_BYTES + TAG_BYTES) throw new Error("Truncated share");
    const key = await crypto.subtle.importKey("raw", shareBytes(secret), "AES-GCM", false, ["decrypt"]);
    const iv = packet.subarray(0, NONCE_BYTES);
    const plaintext = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, key, packet.subarray(NONCE_BYTES));
    return shareText(new Uint8Array(plaintext));
  } catch {
    throw new Error("This short link could not be opened. Copy the entire link and try again.");
  }
}
function parseChannelShareUrl(page) {
  const url = new URL(page);
  if (url.searchParams.get("share") !== "1") {
    return url.searchParams.get("preset") === "gmrs" ? { preset: "gmrs" } : null;
  }
  if (url.hash.startsWith("#c=")) {
    const payload = url.hash.slice(3);
    if (payload.length <= CHANNEL_SHARE_MAX_PAYLOAD_LENGTH && SERIALIZED.test(payload)) return { payload };
  } else if (url.hash.startsWith("#id=")) {
    const parts = url.hash.slice(4).split(".");
    if (parts.length === 2 && parts.every((part) => SHORT_PART.test(part))) {
      const [id, key] = parts;
      return { id, key };
    }
  }
  throw new Error("This channel share link is incomplete or invalid. Copy the entire link and try again.");
}
function channelShareApi(config, page) {
  if (!config) return "";
  const url = new URL(config);
  if (url.origin !== new URL(page).origin && url.protocol !== "https:") throw new Error("Invalid channel share service URL.");
  if (url.href !== `${url.origin}/`) throw new Error("Use the channel share service origin.");
  return url.origin;
}
function apiOptions(options = {}) {
  return {
    credentials: "omit",
    redirect: "error",
    referrerPolicy: "no-referrer",
    signal: AbortSignal.timeout(7e3),
    ...options
  };
}
async function readShareResponse(response, max) {
  if (!response.body) throw new Error("Missing share data.");
  const reader = response.body.getReader();
  const decoder = new TextDecoder("utf-8", { fatal: true });
  let count = 0, result = "";
  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) return result + decoder.decode();
      count += value.length;
      if (count > max) {
        await reader.cancel();
        throw new Error("Share response is too large.");
      }
      result += decoder.decode(value, { stream: true });
    }
  } finally {
    reader.releaseLock();
  }
}
async function createChannelShare(document2, page, api = "", fetchShare = fetch) {
  const payload = await encodeChannelShare(document2);
  const url = new URL(page);
  url.search = "?share=1";
  url.hash = `c=${payload}`;
  if (api) {
    try {
      const encrypted = await encryptShare(payload);
      const response = await fetchShare(`${api}/v1/shares`, apiOptions({
        method: "POST",
        headers: { "Content-Type": "text/plain" },
        body: encrypted.payload
      }));
      if (!response.ok) throw new Error("Share service declined the request.");
      const { id } = JSON.parse(await readShareResponse(response, 512));
      if (typeof id !== "string" || !SHORT_PART.test(id)) throw new Error("Invalid share ID.");
      url.hash = `id=${id}.${encrypted.key}`;
      return { url: url.href, short: true };
    } catch {
      return { url: url.href, short: false, serviceUnavailable: true };
    }
  }
  return { url: url.href, short: false };
}
async function openChannelShare(share, api = "", fetchShare = fetch) {
  if (share.preset === "gmrs") return gmrsPreset();
  if (share.payload) return decodeChannelShare(share.payload);
  if (!api) throw new Error("This site has no short-link service configured. Ask the sender for a full link or a channel CSV.");
  try {
    const response = await fetchShare(`${api}/v1/shares/${share.id}`, apiOptions());
    if (response.status === 404 || response.status === 410) {
      throw new Error("This short link has expired or is not available yet.");
    }
    if (!response.ok) throw new Error("The short-link service is unavailable. Try again in a moment.");
    const ciphertext = await readShareResponse(response, MAX_CIPHERTEXT);
    if (!SERIALIZED.test(ciphertext)) throw new Error("The short-link service returned invalid data.");
    return decodeChannelShare(await decryptShare(ciphertext, share.key));
  } catch (error) {
    if (error.name === "TimeoutError" || error instanceof TypeError) {
      throw new Error("The short-link service could not be reached. Try again in a moment.");
    }
    throw error;
  }
}

// ../src/repo/dist/channels-csv.mjs
var CSV_HEADERS = [
  "radio_mode",
  "channel",
  "action",
  "name",
  "rx_mhz",
  "tx_mhz",
  "modulation",
  "tx_tone_type",
  "tx_tone",
  "tx_dcs_polarity",
  "rx_tone_type",
  "rx_tone",
  "rx_dcs_polarity",
  "power",
  "scan",
  "enabled",
  "offset_direction",
  "ptt_id",
  "scramble",
  "busy_lock",
  "hopping"
];
var LONG_NAME_HEADER = "long_name";
var radioModes = { 78: "Normal", 72: "HAM", 71: "GMRS" };
var powers = ["low", "mid", "high", "unknown"];
var directions = ["none", "minus", "plus", "unknown"];
var pttIds = ["off", "beginning", "end", "both"];
function csvCell(value) {
  return `"${String(value ?? "").replaceAll('"', '""')}"`;
}
function safeName(name) {
  const value = String(name ?? "");
  return /^\s*[=+\-@]/.test(value) || value.startsWith("'") ? `'${value}` : value;
}
function originalName(value) {
  return value.startsWith("'") && (value[1] === "'" || /^\s*[=+\-@]/.test(value.slice(1))) ? value.slice(1) : value;
}
function rowFor(channel, radioMode) {
  const tone = (side, part) => channel[`${side}Tone`]?.[part] ?? "";
  if (channel.clear === true) return [radioMode, channel.n, "clear", ...Array(CSV_HEADERS.length - 3).fill("")];
  return [
    radioMode,
    channel.n,
    "set",
    safeName(channel.name),
    channel.rx,
    channel.tx ?? "",
    channel.mode,
    tone("tx", "type"),
    tone("tx", "value"),
    tone("tx", "polarity"),
    tone("rx", "type"),
    tone("rx", "value"),
    tone("rx", "polarity"),
    powers[channel.power],
    String(!!channel.scan),
    String(!!channel.used),
    directions[channel.offsetDirection],
    pttIds[channel.pttId],
    channel.scramble,
    String(!!channel.busyLock),
    String(!!channel.hopping)
  ];
}
function serializeChannelsCsv(document2) {
  if (!document2 || document2.format !== CHANNELS_FORMAT || document2.formatVersion !== CHANNELS_VERSION || document2.model !== "TD-H9" || !["Normal", "HAM", "GMRS"].includes(document2.mode) || !Array.isArray(document2.channels)) {
    throw new Error("Expected TD-H9 channel data.");
  }
  const hasLongNames = document2.channels.some((channel) => Object.hasOwn(channel, "longName"));
  const columns = hasLongNames ? [...CSV_HEADERS, LONG_NAME_HEADER] : CSV_HEADERS;
  const rows = [columns, ...document2.channels.map((channel) => {
    const row = rowFor(channel, document2.mode);
    if (hasLongNames) row.push(Object.hasOwn(channel, "longName") ? safeName(checkLongName(channel.longName)) : "");
    return row;
  })];
  return rows.map((row) => row.map(csvCell).join(",")).join("\r\n") + "\r\n";
}
function parseRows(text) {
  const source = text.replace(/^\uFEFF/, "");
  const rows = [], row = [];
  let field = "", quoted = false, closed = false;
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (quoted) {
      if (char === '"' && source[i + 1] === '"') {
        field += '"';
        i++;
      } else if (char === '"') {
        quoted = false;
        closed = true;
      } else field += char;
      continue;
    }
    if (char === '"' && !field && !closed) {
      quoted = true;
      continue;
    }
    if (char === ",") {
      row.push(field);
      field = "";
      closed = false;
      continue;
    }
    if (char === "\r" || char === "\n") {
      row.push(field);
      field = "";
      closed = false;
      if (row.length > 1 || row[0] !== "") rows.push(row.slice());
      row.length = 0;
      if (char === "\r" && source[i + 1] === "\n") i++;
      continue;
    }
    if (char === '"' || closed) throw new Error(`Malformed CSV near row ${rows.length + 1}.`);
    field += char;
  }
  if (quoted) throw new Error("CSV has an unclosed quoted field.");
  if (field || row.length || closed) {
    row.push(field);
    if (row.length > 1 || row[0] !== "") rows.push(row);
  }
  return rows;
}
function enumValue(value, options, label, line) {
  const index = options.indexOf(value.trim().toLowerCase());
  if (index < 0) throw new Error(`Row ${line}: ${label} must be ${options.join(", ")}.`);
  return index;
}
function booleanValue(value, label, line) {
  const normalized = value.trim().toLowerCase();
  if (["true", "yes", "on", "1"].includes(normalized)) return true;
  if (["false", "no", "off", "0"].includes(normalized)) return false;
  throw new Error(`Row ${line}: ${label} must be true or false.`);
}
function toneValue(typeCell, valueCell, polarityCell, side, line) {
  const type = typeCell.trim().toLowerCase();
  const value = valueCell.trim();
  const polarity = (polarityCell.trim() || "N").toUpperCase();
  if (type === "off") return { type, value: "", polarity: "N" };
  if (type === "ctcss") {
    const number = Number(value);
    if (!Number.isFinite(number) || !CTCSS_TONES.some((t) => t.toFixed(1) === number.toFixed(1))) throw new Error(`Row ${line}: unsupported ${side} CTCSS tone.`);
    return { type, value: number.toFixed(1), polarity: "N" };
  }
  if (type === "dcs") {
    const code = value.padStart(3, "0");
    if (!DCS_CODES.includes(code) || !["N", "R"].includes(polarity)) throw new Error(`Row ${line}: unsupported ${side} DCS code or polarity.`);
    return { type, value: code, polarity };
  }
  if (type === "raw" && /^[0-9a-f]{4}$/i.test(value)) return { type, value: value.toLowerCase(), polarity: "N" };
  throw new Error(`Row ${line}: ${side} tone type must be off, ctcss, dcs, or an existing raw value.`);
}
function frequency(value, label, line, optional = false) {
  const trimmed = value.trim();
  if (optional && !trimmed) return "";
  try {
    encodeFrequency(trimmed, label);
  } catch (error) {
    throw new Error(`Row ${line}: ${error.message}`);
  }
  return Number(trimmed).toFixed(5);
}
function parseChannelsCsv(text, image) {
  if (!(image instanceof Uint8Array) || image.length !== 12616 || ![84, 68, 72, 57, 255, 255, 255].every((byte, index) => image[index] === byte) || !radioModes[image[7]]) {
    throw new Error("Load a TD-H9 image before importing channels.");
  }
  const rows = parseRows(text);
  if (!rows.length) throw new Error("Channels CSV is empty.");
  const headers = rows.shift().map((value) => value.trim().toLowerCase());
  if (new Set(headers).size !== headers.length || CSV_HEADERS.some((header) => !headers.includes(header))) throw new Error(`Channels CSV needs these columns: ${CSV_HEADERS.join(", ")}.`);
  const field = (row, key) => row[headers.indexOf(key)];
  const channels = [], seen = /* @__PURE__ */ new Set(), mode = radioModes[image[7]];
  for (const [index, row] of rows.entries()) {
    const line = index + 2;
    if (row.length !== headers.length) throw new Error(`Row ${line}: expected ${headers.length} columns, found ${row.length}.`);
    if (field(row, "radio_mode").trim().toLowerCase() !== mode.toLowerCase()) throw new Error(`Row ${line}: radio_mode must match the loaded ${mode} image.`);
    const numberCell = field(row, "channel").trim();
    const n = Number(numberCell);
    if (!/^\d+$/.test(numberCell) || !Number.isInteger(n) || n < 1 || n > CHANNEL_COUNT || seen.has(n)) throw new Error(`Row ${line}: invalid or duplicate channel number (1\u2013${CHANNEL_COUNT}).`);
    seen.add(n);
    const action = field(row, "action").trim().toLowerCase();
    if (action === "clear") {
      channels.push({ n, clear: true });
      continue;
    }
    if (action !== "set") throw new Error(`Row ${line}: action must be set or clear.`);
    const name = originalName(field(row, "name"));
    const longName = field(row, LONG_NAME_HEADER);
    const longNameEntry = longName === void 0 ? {} : {
      longName: checkLongName(originalName(longName), `Row ${line}: long name`)
    };
    if (!/^[\x20-\x7e]{0,8}$/.test(name)) throw new Error(`Row ${line}: name must be at most 8 plain ASCII characters.`);
    const modulation = field(row, "modulation").trim().toUpperCase();
    if (!["FM", "NFM", "AM", "NAM"].includes(modulation)) throw new Error(`Row ${line}: modulation must be FM, NFM, AM, or NAM.`);
    const scrambleCell = field(row, "scramble").trim(), scramble = Number(scrambleCell);
    if (!/^\d+$/.test(scrambleCell) || !Number.isInteger(scramble) || scramble < 0 || scramble > 255) throw new Error(`Row ${line}: scramble must be 0\u2013255.`);
    channels.push({
      n,
      name,
      ...longNameEntry,
      rx: frequency(field(row, "rx_mhz"), "RX", line),
      tx: frequency(field(row, "tx_mhz"), "TX", line, true),
      used: booleanValue(field(row, "enabled"), "enabled", line),
      scan: booleanValue(field(row, "scan"), "scan", line),
      rxTone: toneValue(field(row, "rx_tone_type"), field(row, "rx_tone"), field(row, "rx_dcs_polarity"), "RX", line),
      txTone: toneValue(field(row, "tx_tone_type"), field(row, "tx_tone"), field(row, "tx_dcs_polarity"), "TX", line),
      scramble,
      pttId: enumValue(field(row, "ptt_id"), pttIds, "ptt_id", line),
      hopping: booleanValue(field(row, "hopping"), "hopping", line),
      busyLock: booleanValue(field(row, "busy_lock"), "busy_lock", line),
      power: enumValue(field(row, "power"), powers, "power", line),
      mode: modulation,
      offsetDirection: enumValue(field(row, "offset_direction"), directions, "offset_direction", line)
    });
  }
  return { format: CHANNELS_FORMAT, formatVersion: CHANNELS_VERSION, model: "TD-H9", mode, replaceAll: false, channels };
}

// ../src/repo/dist/protocol.mjs
async function readBlockReply(address, size, mode, readExact2, readOptionalByte) {
  const expected = Uint8Array.of(87, address >> 8 & 255, address & 255, size);
  let header = await readExact2(4);
  if (mode !== "yes" && !header.every((byte, index) => byte === expected[index])) {
    const next = await readExact2(1);
    const shifted = Uint8Array.of(header[1], header[2], header[3], next[0]);
    if (shifted.every((byte, index) => byte === expected[index])) {
      header = shifted;
      mode = "yes";
    }
  }
  if (!header.every((byte, index) => byte === expected[index])) {
    throw new Error(`Invalid read header at 0x${address.toString(16)}: ${[...header].map((b) => b.toString(16).padStart(2, "0")).join(" ")}.`);
  }
  const data = await readExact2(size);
  if (mode === "yes") await readExact2(1);
  else if (mode === "auto") mode = await readOptionalByte() === null ? "no" : "yes";
  return { data, mode };
}

// ../src/repo/dist/boot-logo/resource.mjs?v=20261127status
var CHIP_SIZE = 16777216;
var BANK_SIZE = 32768;
var BLOCK = 32;
var STATUS_BASE = 16384;
var DATA_BASE = 32768;
var PARTITIONS = [
  { name: "filesystem", origin: 0, length: 1048576 },
  { name: "voice", origin: 1048576, length: 3145728 },
  { name: "font", origin: 4194304, length: 4194304 },
  { name: "sys_data", origin: 8388608, length: 1048576 },
  { name: "rw_freq", origin: 9437184, length: 1048576 },
  { name: "resource", origin: 10485760, length: 3145728 },
  { name: "record", origin: 13631488, length: 3145728 }
];
function hex(bytes) {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join(" ");
}
function statusAddress(bank) {
  if (!Number.isInteger(bank) || bank < 0 || bank >= CHIP_SIZE / BANK_SIZE) throw new Error("Bank must be 0\u2013511.");
  return STATUS_BASE + bank * BLOCK;
}
function dataAddress(chipAddress) {
  if (!Number.isInteger(chipAddress) || chipAddress < 0 || chipAddress >= CHIP_SIZE || chipAddress % BLOCK) {
    throw new Error("Chip address must be 32-byte aligned inside 16 MiB.");
  }
  return DATA_BASE + chipAddress % BANK_SIZE;
}
function checkRange(start, length) {
  if (!Number.isInteger(start) || !Number.isInteger(length) || start < 0 || length <= 0 || start % BLOCK || length % BLOCK || start + length > CHIP_SIZE) {
    throw new Error("Range must be 32-byte aligned, nonempty, and inside 16 MiB.");
  }
}
var MissingResourceServiceError = class extends Error {
};
function parseStatus(bytes, bank) {
  if (bytes.length !== BLOCK) throw new Error("Status block must be 32 bytes.");
  if (hex(bytes.slice(0, 4)) !== "48 39 52 53") {
    throw new MissingResourceServiceError(`No resource service at status slot (got ${hex(bytes.slice(0, 4))}).`);
  }
  if (![1, 2].includes(bytes[4])) throw new Error(`Unsupported service version ${bytes[4]}.`);
  if (bytes[11] !== 90) throw new Error("Status block trailer is wrong.");
  const echoed = bytes[9] | bytes[10] << 8;
  if (echoed !== bank) throw new Error(`Radio selected bank ${echoed}, expected ${bank}.`);
  const jedec = [...bytes.slice(5, 8)];
  const status2 = { version: bytes[4], ready: bytes[8] === 1, jedec, bank: echoed };
  if (bytes[4] === 2) {
    status2.write = {
      result: bytes[12],
      resultText: RESULTS[bytes[12]] || `unknown result ${bytes[12]}`,
      programming: bytes[13] === 2,
      pointer: bytes[14] | bytes[15] << 8 | bytes[16] << 16,
      operations: bytes[17],
      crc: bytes[18] | bytes[19] << 8
    };
  }
  return status2;
}
var SECTOR = 4096;
var CONTROL_ADDRESS = 16384;
var DATA_ADDRESS = 16416;
var OP = { disarm: 0, erase: 1, program: 2 };
var RESULTS = {
  0: "ok",
  1: "bad magic",
  2: "flash not ready",
  3: "partition refused",
  4: "misaligned",
  5: "sector CRC mismatch",
  6: "erase verify failed",
  7: "not armed",
  8: "bad W checksum",
  9: "out of range",
  10: "target not erased",
  11: "program verify failed",
  12: "bad op",
  254: "no command since boot"
};
var WRITABLE = /* @__PURE__ */ new Set(["voice", "font", "resource"]);
function partitionAt(chipAddress) {
  return PARTITIONS.find((part) => chipAddress >= part.origin && chipAddress < part.origin + part.length);
}
function writable(chipAddress) {
  return WRITABLE.has(partitionAt(chipAddress)?.name);
}
function crc16(bytes) {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let bit2 = 0; bit2 < 8; bit2++) crc = crc & 32768 ? (crc << 1 ^ 4129) & 65535 : crc << 1 & 65535;
  }
  return crc;
}
function writeFrame(address, payload) {
  if (payload.length !== BLOCK) throw new Error("W payload must be 32 bytes.");
  const checksum = payload.reduce((sum, byte) => sum + byte & 255, 0);
  return Uint8Array.of(87, address >> 8, address & 255, BLOCK, ...payload, checksum);
}
function controlFrame(op, chipAddress = 0, crc = 0) {
  if (!Object.values(OP).includes(op)) throw new Error("Unknown write-service op.");
  if (op !== OP.disarm) {
    if (!Number.isInteger(chipAddress) || chipAddress < 0 || chipAddress >= CHIP_SIZE) throw new Error("Chip address outside 16 MiB.");
    if (!writable(chipAddress)) throw new Error("Only voice, font, and resource are writable.");
    if (op === OP.erase && chipAddress % SECTOR) throw new Error("Erase needs a 4 KiB aligned sector.");
    if (op === OP.program && chipAddress % BLOCK) throw new Error("Programming starts on a 32-byte boundary.");
  }
  const payload = new Uint8Array(BLOCK);
  payload.set([72, 57, 87, 82, op, chipAddress & 255, chipAddress >> 8 & 255, chipAddress >> 16 & 255, crc & 255, crc >> 8]);
  return writeFrame(CONTROL_ADDRESS, payload);
}
function dataFrame(bytes) {
  return writeFrame(DATA_ADDRESS, bytes);
}
var BULK_BASE = 15360;
var BULK_SIZES = [16, 48, 112, 176, 240];
var BULK_STATUS = {
  0: "ok",
  2: "flash not ready or read failed",
  3: "TX queue full",
  4: "bad slot",
  5: "no bank selected",
  6: "notification submit failed",
  7: "not connected",
  8: "link request returned an error"
};
var BULK_HEADER = 4;
var LINK_FAST_ADDRESS = BULK_BASE + 16 * BLOCK;
var LINK_STOCK_ADDRESS = BULK_BASE + 17 * BLOCK;
var LINK_FIXED_ADDRESS = BULK_BASE + 18 * BLOCK;
var RAM_SELECT_ADDRESS = BULK_BASE + 19 * BLOCK;
var RAM_SIZE = 196608;
function bulkSlotAddress(sizeIndex, wait = false) {
  if (!Number.isInteger(sizeIndex) || sizeIndex < 0 || sizeIndex >= BULK_SIZES.length) throw new Error("Bad bulk size index.");
  return BULK_BASE + (sizeIndex + (wait ? 8 : 0)) * BLOCK;
}
function parseBulkReply(bytes) {
  if (bytes.length !== BLOCK) throw new Error("Bulk reply must be 32 bytes.");
  if (hex(bytes.slice(0, 4)) !== "48 39 42 4b") return null;
  const word = (offset) => bytes[offset] | bytes[offset + 1] << 8 | bytes[offset + 2] << 16 | bytes[offset + 3] << 24 >>> 0;
  const result = word(4) >>> 0;
  const counts = word(8) >>> 0;
  const cursor = word(12) >>> 0;
  return {
    status: result >>> 24,
    statusText: BULK_STATUS[result >>> 24] || `unknown ${result >>> 24}`,
    start: result & 16777215,
    count: counts & 4095,
    capacity: counts >>> 12 & 1023,
    waitRecoveries: counts >>> 22,
    cursor: cursor & 16777215,
    cursorValid: cursor >>> 24 === 183 || cursor >>> 24 === 184,
    cursorRam: cursor >>> 24 === 184
  };
}
function assembleBulk(packets, reply, size) {
  let length = 0;
  packets.forEach((packet, index) => {
    if (packet[2] !== (index & 255)) throw new Error(`Bulk packet ${index} has sequence ${packet[2]}.`);
    const dataLength = packet[3];
    if (packet.length !== dataLength + BULK_HEADER) throw new Error(`Bulk packet ${index} is ${packet.length} bytes, expected ${dataLength + BULK_HEADER}.`);
    if (!dataLength || dataLength % 8 || dataLength > size) throw new Error(`Bulk packet ${index} carries ${dataLength} bytes (limit ${size}).`);
    length += dataLength;
  });
  if (length !== reply.count) throw new Error(`Received ${length} bulk bytes, radio sent ${reply.count}.`);
  const data = new Uint8Array(length);
  let offset = 0;
  for (const packet of packets) {
    data.set(packet.subarray(BULK_HEADER), offset);
    offset += packet[3];
  }
  return data;
}
var LOGO_ADDRESS = 10485760;
var LOGO_WIDTH = 160;
var LOGO_HEIGHT = 128;
var LOGO_BYTES = LOGO_WIDTH * LOGO_HEIGHT * 2;
function logoSectorPlan(current, next) {
  if (current.length !== LOGO_BYTES || next.length !== LOGO_BYTES) throw new Error("Both logos must be 40,960 bytes.");
  const plan = [];
  for (let offset = 0; offset < LOGO_BYTES; offset += SECTOR) {
    const old = current.subarray(offset, offset + SECTOR);
    const fresh = next.subarray(offset, offset + SECTOR);
    if (old.some((byte, index) => byte !== fresh[index])) {
      plan.push({ address: LOGO_ADDRESS + offset, offset, oldCrc: crc16(old), erasedTarget: fresh.every((byte) => byte === 255) });
    }
  }
  return plan;
}

// ../src/repo/dist/boot-logo/radio.mjs?v=programmer-usb
var MAGIC2 = Uint8Array.of(80, 86, 79, 74, 72, 92, 20);
var IDENTITY = Uint8Array.of(84, 68, 72, 57, 255, 255, 255);
var MAX_RETRIES = 5;
var ERASED_CRC = 57406;
var CHECK_EVERY = 16;
var USB_BUFFER_SIZE = 64 * 1024;
var sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
var BulkUnsupported = class extends Error {
};
var Stopped = class extends Error {
};
var ResourceRadio = class {
  // write(bytes) sends one complete clone request.
  constructor({ write, log: log2 = () => {
  }, linkDelayMs = 1500, transport = "bluetooth" }) {
    this.write = write;
    this.log = log2;
    this.linkDelayMs = linkDelayMs;
    this.transport = transport;
    this.queue = [];
    this.wake = null;
    this.checksumMode = "auto";
    this.bulkSizeIndex = BULK_SIZES.indexOf(176);
    this.bulkActive = false;
    this.bulkPartial = null;
    this.bulkPackets = [];
    this.notificationSizes = [];
    this.stopRequested = false;
  }
  // Feed a Bluetooth notification or serial chunk. Bulk packets (B7 5A seq len) may arrive split
  // across notifications larger than the link MTU and are reassembled by
  // their length byte; everything else is reply bytes.
  receive(bytes) {
    let rest = bytes;
    if (this.bulkActive && this.notificationSizes.length < 64) this.notificationSizes.push(rest.length);
    while (rest.length) {
      if (this.bulkPartial) {
        const take = Math.min(rest.length, this.bulkPartial.bytes.length - this.bulkPartial.filled);
        this.bulkPartial.bytes.set(rest.subarray(0, take), this.bulkPartial.filled);
        this.bulkPartial.filled += take;
        rest = rest.subarray(take);
        if (this.bulkPartial.filled === this.bulkPartial.bytes.length) {
          this.bulkPackets.push(this.bulkPartial.bytes);
          this.bulkPartial = null;
        }
      } else if (this.bulkActive && rest.length >= BULK_HEADER && rest[0] === 183 && rest[1] === 90) {
        this.bulkPartial = { bytes: new Uint8Array(rest[3] + BULK_HEADER), filled: 0 };
      } else {
        this.queue.push(...rest);
        rest = rest.subarray(rest.length);
      }
    }
    if (this.wake) {
      const resolve = this.wake;
      this.wake = null;
      resolve();
    }
  }
  async readExact(length, timeoutMs = 2500) {
    const output = new Uint8Array(length);
    const deadline = Date.now() + timeoutMs;
    let offset = 0;
    while (offset < length) {
      while (this.queue.length && offset < length) output[offset++] = this.queue.shift();
      if (offset === length) break;
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new Error(`Timed out waiting for radio (${offset}/${length} bytes).`);
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          this.wake = null;
          reject(new Error(`Timed out waiting for radio (${offset}/${length} bytes).`));
        }, remaining);
        this.wake = () => {
          clearTimeout(timer);
          resolve();
        };
      });
    }
    return output;
  }
  async send(bytes) {
    this.log(`write ${bytes.length} ${hex(bytes.subarray(0, 16))}`, "debug");
    await this.write(bytes);
  }
  async expectAck(label) {
    const reply = await this.readExact(1);
    if (reply[0] !== 6) throw new Error(`${label}: expected ACK 06, got ${hex(reply)}.`);
  }
  async enterProgramming() {
    this.queue = [];
    this.checksumMode = "auto";
    await this.send(MAGIC2);
    await this.expectAck("Handshake");
    await this.send(Uint8Array.of(2));
    let first = (await this.readExact(1))[0];
    for (let skipped = 0; first === 6 && skipped < 4; skipped++) first = (await this.readExact(1))[0];
    const ident = Uint8Array.of(first, ...await this.readExact(7));
    if (!IDENTITY.every((byte, index) => ident[index] === byte) || ![78, 72, 71].includes(ident[7])) {
      throw new Error(`Unexpected TD-H9 identity: ${hex(ident)}.`);
    }
    await this.send(Uint8Array.of(6));
    await this.expectAck("Enter programming");
  }
  async leaveProgramming() {
    try {
      await this.send(Uint8Array.of(69));
    } catch {
    }
    await sleep(300);
    this.queue = [];
  }
  async readBlock(address) {
    await this.send(Uint8Array.of(82, address >> 8, address & 255, BLOCK));
    const reply = await readBlockReply(address, BLOCK, this.checksumMode, (length) => this.readExact(length), async () => {
      try {
        return (await this.readExact(1, 150))[0];
      } catch (error) {
        if (error.message.startsWith("Timed out")) return null;
        throw error;
      }
    });
    this.checksumMode = reply.mode;
    return reply.data;
  }
  async selectBank(bank) {
    return parseStatus(await this.readBlock(statusAddress(bank)), bank);
  }
  // One status read: service version, flash ready, JEDEC ID, write state.
  async checkService() {
    await this.enterProgramming();
    try {
      return await this.selectBank(0);
    } finally {
      await this.leaveProgramming();
    }
  }
  checkStop() {
    if (this.stopRequested) throw new Stopped("Stopped by user.");
  }
  // 32-byte reads (works on every service version; about 1 KiB/s).
  async readSlow(start, length, onProgress) {
    checkRange(start, length);
    const output = new Uint8Array(length);
    const began = performance.now();
    let offset = 0, bank = -1, retries = 0;
    await this.enterProgramming();
    try {
      while (offset < length) {
        this.checkStop();
        const chip = start + offset;
        const nextBank = Math.floor(chip / BANK_SIZE);
        try {
          if (bank !== nextBank) {
            const state = await this.selectBank(nextBank);
            if (!state.ready) throw new Error("Flash stopped reporting ready.");
            bank = nextBank;
          }
          output.set(await this.readBlock(dataAddress(chip)), offset);
        } catch (error) {
          if (this.stopRequested || error instanceof Stopped || ++retries > MAX_RETRIES) throw error;
          this.log(`Retry ${retries} reading flash at 0x${chip.toString(16)}: ${error.message}`, "warn");
          await this.leaveProgramming();
          await this.enterProgramming();
          bank = -1;
          continue;
        }
        offset += BLOCK;
        retries = 0;
        if (offset % (16 * BLOCK) === 0 || offset === length) {
          onProgress(offset / length, offset / ((performance.now() - began) / 1e3));
        }
      }
    } finally {
      await this.leaveProgramming();
    }
    return { bytes: output, seconds: (performance.now() - began) / 1e3, method: "32-byte" };
  }
  // Bulk read: the radio streams up to 2 KiB per request from the cursor set
  // by the bank-select status read; every byte is matched to its report.
  // Select the bank for `pos`; in RAM mode also switch its cursor to RAM.
  async selectCursor(pos, ram) {
    await this.selectBank(pos / BANK_SIZE);
    if (!ram) return;
    const reply = parseBulkReply(await this.readBlock(RAM_SELECT_ADDRESS));
    if (!reply || reply.status !== 0 || reply.start !== pos) {
      throw new BulkUnsupported(`This firmware has no RAM read (slot 19: ${reply ? reply.statusText : "no bulk reply"}).`);
    }
  }
  async readFast(start, length, onProgress, { ram = false } = {}) {
    if (start % BANK_SIZE) throw new BulkUnsupported("Fast read needs a 32 KiB aligned start.");
    const output = new Uint8Array(length);
    const end = start + length;
    const began = performance.now();
    let pos = start, retries = 0, linkRequested = false, sizesChecked = false;
    this.notificationSizes = [];
    await this.enterProgramming();
    await this.selectCursor(pos, ram);
    const link = parseBulkReply(await this.readBlock(LINK_FIXED_ADDRESS));
    if (link) {
      linkRequested = link.status === 0;
      this.log(`Requested a fixed 15 ms, latency-0 link: ${link.statusText}.`, link.status === 0 ? "info" : "warn");
      await sleep(this.linkDelayMs);
    }
    try {
      while (pos < end) {
        this.checkStop();
        try {
          this.bulkPackets = [];
          this.bulkPartial = null;
          this.bulkActive = true;
          const reply = parseBulkReply(await this.readBlock(bulkSlotAddress(this.bulkSizeIndex, false)));
          if (!reply) throw new BulkUnsupported("This firmware has no bulk read.");
          if (!sizesChecked) {
            sizesChecked = true;
            const linkPayload = this.notificationSizes[0];
            if (linkPayload && linkPayload < BULK_SIZES[this.bulkSizeIndex] + BULK_HEADER) {
              const fitting = BULK_SIZES.findLastIndex((size) => size + BULK_HEADER <= linkPayload);
              if (fitting >= 0) {
                this.log(`Link payload is ${linkPayload} bytes; using ${BULK_SIZES[fitting]}-byte packets.`, "warn");
                this.bulkSizeIndex = fitting;
              }
            }
          }
          if (reply.count === 0 && reply.status === 6 && this.bulkSizeIndex > 0) {
            this.bulkSizeIndex--;
            continue;
          }
          if (reply.count === 0 && reply.status === 3) {
            await sleep(30);
            continue;
          }
          if (reply.count === 0) throw new Error(`Bulk read: ${reply.statusText}`);
          if (reply.start !== pos) throw new Error(`Radio cursor at 0x${reply.start.toString(16)}, expected 0x${pos.toString(16)}.`);
          let data;
          try {
            data = assembleBulk(this.bulkPackets, reply, BULK_SIZES[this.bulkSizeIndex]);
          } catch (error) {
            if (/expected \d+\.$/.test(error.message) && this.bulkSizeIndex > 0) this.bulkSizeIndex--;
            throw error;
          }
          output.set(data.subarray(0, Math.min(data.length, end - pos)), pos - start);
          pos += data.length;
          if (!reply.cursorValid || reply.cursorRam !== ram || reply.cursor !== (pos & 16777215)) throw new Error("Radio cursor disagrees with the bytes received.");
          retries = 0;
          const doneBytes = Math.min(pos, end) - start;
          onProgress(doneBytes / length, doneBytes / ((performance.now() - began) / 1e3));
        } catch (error) {
          if (this.bulkPartial && this.bulkSizeIndex > 0) this.bulkSizeIndex--;
          this.bulkPartial = null;
          if (error instanceof BulkUnsupported || error instanceof Stopped || ++retries > MAX_RETRIES) throw error;
          this.log(`Fast retry ${retries} at 0x${pos.toString(16)}: ${error.message}`, "warn");
          await this.leaveProgramming();
          await this.enterProgramming();
          pos = Math.floor(pos / BANK_SIZE) * BANK_SIZE;
          await this.selectCursor(pos, ram);
        }
      }
    } finally {
      this.bulkActive = false;
    }
    if (linkRequested) {
      const restored = parseBulkReply(await this.readBlock(LINK_STOCK_ADDRESS));
      this.log(`Restored stock link parameters: ${restored?.statusText ?? "no reply"}.`, "info");
    }
    await this.leaveProgramming();
    return { bytes: output, seconds: (performance.now() - began) / 1e3, method: "fast" };
  }
  // Research builds only: read RAM (32 KiB-aligned start, inside 0x00000-0x2FFFF).
  async readRam(start, length, onProgress = () => {
  }) {
    if (start % BANK_SIZE || length <= 0 || length % BLOCK || start + length > RAM_SIZE) {
      throw new Error("RAM reads need a 32 KiB-aligned start inside 0x00000-0x2FFFF.");
    }
    return this.readFast(start, length, onProgress, { ram: true });
  }
  // onProgress(fraction, bytesPerSecond)
  async readRange(start, length, onProgress = () => {
  }) {
    if (this.transport === "serial") return this.readSlow(start, length, onProgress);
    try {
      return await this.readFast(start, length, onProgress);
    } catch (error) {
      if (!(error instanceof BulkUnsupported)) throw error;
      this.log(`${error.message} Using 32-byte reads.`, "warn");
      await this.leaveProgramming();
      return this.readSlow(start, length, onProgress);
    }
  }
  // Timing of each write (diagnostic): sending the request, then the wait
  // for the radio's 06. uploadPack logs a summary per sector.
  async sendWrite(frame) {
    const began = performance.now();
    await this.send(frame);
    const sent = performance.now();
    await this.expectAck("Write");
    (this.writeTimes ??= []).push([sent - began, performance.now() - sent]);
  }
  // Status read through the sector's own bank (S2 status bytes 12-19).
  async writeStatus(address) {
    const state = await this.selectBank(Math.floor(address / BANK_SIZE));
    if (state.version !== 2) throw new Error("This radio runs firmware without the boot-logo write service.");
    if (!state.ready) throw new Error("Flash is not ready.");
    return state.write;
  }
  async expectWrite(address, label, check) {
    const state = await this.writeStatus(address);
    if (state.result !== 0 || check && !check(state)) {
      throw new Error(`${label}: radio reports ${state.resultText} (pointer 0x${state.pointer.toString(16)}, CRC 0x${state.crc.toString(16)}).`);
    }
    return state;
  }
  // Rewrite the logo sectors that differ between `current` (read from this
  // radio) and `next`. Each erase proves the sector still holds `current`
  // (CRC); each 32-byte block is checked by the radio; the whole logo is read
  // back at the end. `current` is updated as sectors complete, so a stopped
  // write can be resumed by planning again. onProgress(fraction, phase).
  async writeLogo(current, next, onProgress = () => {
  }) {
    const plan = logoSectorPlan(current, next);
    if (!plan.length) return { sectors: 0, bytes: current };
    const ERASE_UNITS = 14, VERIFY_UNITS = 128;
    const writeUnits = plan.reduce((sum, entry) => sum + ERASE_UNITS + (entry.erasedTarget ? 0 : SECTOR / BLOCK), 0);
    const total = writeUnits + VERIFY_UNITS;
    let done = 0;
    const advance = (units, text) => {
      done += units;
      onProgress(done / total, text);
    };
    let armed = false;
    let linkRequested = false;
    await this.enterProgramming();
    try {
      const link = this.transport === "bluetooth" ? parseBulkReply(await this.readBlock(LINK_FIXED_ADDRESS)) : null;
      if (link) {
        linkRequested = link.status === 0;
        this.log(`Requested a fixed 15 ms, latency-0 link for writing: ${link.statusText}.`, link.status === 0 ? "info" : "warn");
        await sleep(this.linkDelayMs);
      }
      for (const [index, entry] of plan.entries()) {
        this.checkStop();
        const label = `0x${entry.address.toString(16)}`;
        const where = `Sector ${index + 1} of ${plan.length}`;
        advance(0, `${where}: erasing`);
        await this.sendWrite(controlFrame(OP.erase, entry.address, entry.oldCrc));
        await this.expectWrite(entry.address, `Erase ${label}`, (state) => state.crc === ERASED_CRC);
        current.fill(255, entry.offset, entry.offset + SECTOR);
        advance(ERASE_UNITS, `${where}: erased`);
        if (entry.erasedTarget) continue;
        const data = next.subarray(entry.offset, entry.offset + SECTOR);
        await this.sendWrite(controlFrame(OP.program, entry.address));
        armed = true;
        await this.expectWrite(entry.address, `Begin ${label}`, (state) => state.programming && state.pointer === entry.address);
        for (let offset = 0; offset < SECTOR; offset += BLOCK) {
          await this.sendWrite(dataFrame(data.subarray(offset, offset + BLOCK)));
          if (offset / BLOCK % CHECK_EVERY === CHECK_EVERY - 1) {
            await this.expectWrite(
              entry.address,
              `Program ${label}+0x${(offset + BLOCK - CHECK_EVERY * BLOCK).toString(16)}..0x${(offset + BLOCK).toString(16)}`,
              (state) => state.pointer === entry.address + offset + BLOCK && state.programming === offset + BLOCK < SECTOR
            );
          }
          advance(1, `${where}: ${offset + BLOCK} of ${SECTOR} bytes`);
        }
        armed = false;
        current.set(data, entry.offset);
      }
    } catch (error) {
      if (armed) {
        try {
          await this.sendWrite(controlFrame(OP.disarm));
        } catch {
        }
      }
      if (linkRequested) {
        try {
          await this.readBlock(LINK_STOCK_ADDRESS);
        } catch {
        }
      }
      await this.leaveProgramming();
      throw error;
    }
    await this.leaveProgramming();
    const check = await this.readRange(LOGO_ADDRESS, LOGO_BYTES, (fraction) => onProgress((writeUnits + fraction * VERIFY_UNITS) / total, "Verifying the whole logo"));
    const differing = check.bytes.reduce((count, byte, index) => count + (byte !== next[index]), 0);
    if (differing) throw new Error(`Read-back differs from the new logo in ${differing} bytes.`);
    current.set(check.bytes);
    return { sectors: plan.length, bytes: check.bytes };
  }
};
async function connectUsb({ log: log2 = () => {
}, onDisconnect = () => {
}, onReceive = () => {
} } = {}) {
  const serial = globalThis.navigator?.serial;
  if (!serial) throw new Error("USB-C requires desktop Chrome or Edge over HTTPS.");
  const known = (await serial.getPorts()).filter((port2) => {
    const { usbVendorId, usbProductId } = port2.getInfo();
    return usbVendorId === 19530 && usbProductId === 16725;
  });
  const port = known.length === 1 ? known[0] : await serial.requestPort();
  await port.open({ baudRate: 115200, bufferSize: USB_BUFFER_SIZE });
  if (!port.readable || !port.writable) {
    await port.close().catch(() => {
    });
    throw new Error("The USB serial port disconnected while opening.");
  }
  const reader = port.readable.getReader();
  let writer = port.writable.getWriter();
  let sent = 0;
  let closing;
  const radio = new ResourceRadio({ transport: "serial", log: log2, write: async (bytes) => {
    if (closing) throw new Error("USB-C radio disconnected.");
    if (sent + bytes.length > USB_BUFFER_SIZE) {
      await writer.close();
      writer.releaseLock();
      if (closing || !port.writable) throw new Error("USB-C radio disconnected.");
      writer = port.writable.getWriter();
      sent = 0;
    }
    await writer.write(bytes);
    sent += bytes.length;
  } });
  const reading = (async () => {
    try {
      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        radio.receive(value);
        onReceive(value);
      }
    } catch (error) {
      if (!closing) log2(`USB serial: ${error.message}`, "warn");
    }
  })();
  function disconnect() {
    if (!closing) {
      radio.stopRequested = true;
      closing = (async () => {
        await reader.cancel().catch(() => {
        });
        await reading;
        reader.releaseLock();
        writer.releaseLock();
        await port.close().catch((error) => log2(`USB serial close: ${error.message}`, "warn"));
        onDisconnect();
      })();
    }
    return closing;
  }
  void reading.then(disconnect);
  return { radio, name: "TD-H9 (USB-C)", disconnect };
}

// ../src/repo/dist/boot-logo/resource.mjs?v=20261108a
var CHIP_SIZE2 = 16777216;
var BANK_SIZE2 = 32768;
var BLOCK2 = 32;
var STATUS_BASE2 = 16384;
function hex2(bytes) {
  return [...bytes].map((byte) => byte.toString(16).padStart(2, "0")).join(" ");
}
function statusAddress2(bank) {
  if (!Number.isInteger(bank) || bank < 0 || bank >= CHIP_SIZE2 / BANK_SIZE2) throw new Error("Bank must be 0\u2013511.");
  return STATUS_BASE2 + bank * BLOCK2;
}
var MissingResourceServiceError2 = class extends Error {
};
function parseStatus2(bytes, bank) {
  if (bytes.length !== BLOCK2) throw new Error("Status block must be 32 bytes.");
  if (hex2(bytes.slice(0, 4)) !== "48 39 52 53") {
    throw new MissingResourceServiceError2(`No resource service at status slot (got ${hex2(bytes.slice(0, 4))}).`);
  }
  if (![1, 2].includes(bytes[4])) throw new Error(`Unsupported service version ${bytes[4]}.`);
  if (bytes[11] !== 90) throw new Error("Status block trailer is wrong.");
  const echoed = bytes[9] | bytes[10] << 8;
  if (echoed !== bank) throw new Error(`Radio selected bank ${echoed}, expected ${bank}.`);
  const jedec = [...bytes.slice(5, 8)];
  const status2 = { version: bytes[4], ready: bytes[8] === 1, jedec, bank: echoed };
  if (bytes[4] === 2) {
    status2.write = {
      result: bytes[12],
      resultText: RESULTS2[bytes[12]] || `unknown result ${bytes[12]}`,
      programming: bytes[13] === 2,
      pointer: bytes[14] | bytes[15] << 8 | bytes[16] << 16,
      operations: bytes[17],
      crc: bytes[18] | bytes[19] << 8
    };
  }
  return status2;
}
var SECTOR2 = 4096;
var RESULTS2 = {
  0: "ok",
  1: "bad magic",
  2: "flash not ready",
  3: "partition refused",
  4: "misaligned",
  5: "sector CRC mismatch",
  6: "erase verify failed",
  7: "not armed",
  8: "bad W checksum",
  9: "out of range",
  10: "target not erased",
  11: "program verify failed",
  12: "bad op",
  254: "no command since boot"
};
function crc162(bytes) {
  let crc = 0;
  for (const byte of bytes) {
    crc ^= byte << 8;
    for (let bit2 = 0; bit2 < 8; bit2++) crc = crc & 32768 ? (crc << 1 ^ 4129) & 65535 : crc << 1 & 65535;
  }
  return crc;
}
var BULK_BASE2 = 15360;
var LINK_FAST_ADDRESS2 = BULK_BASE2 + 16 * BLOCK2;
var LINK_STOCK_ADDRESS2 = BULK_BASE2 + 17 * BLOCK2;
var LINK_FIXED_ADDRESS2 = BULK_BASE2 + 18 * BLOCK2;
var RAM_SELECT_ADDRESS2 = BULK_BASE2 + 19 * BLOCK2;
var LOGO_ADDRESS2 = 10485760;
var LOGO_WIDTH2 = 160;
var LOGO_HEIGHT2 = 128;
var LOGO_BYTES2 = LOGO_WIDTH2 * LOGO_HEIGHT2 * 2;
var STOCK_LOGO_SHA256 = "54d2077d9d17900e898b3326f744f5678b2ae37e0fb305f5705505665bf04574";
function fitRect(srcWidth, srcHeight, fit = "contain") {
  if (!(srcWidth > 0 && srcHeight > 0)) throw new Error("Image has no pixels.");
  if (fit === "stretch") return { x: 0, y: 0, width: LOGO_WIDTH2, height: LOGO_HEIGHT2 };
  if (fit !== "contain" && fit !== "cover") throw new Error(`Unknown fit "${fit}".`);
  const scale = (fit === "cover" ? Math.max : Math.min)(LOGO_WIDTH2 / srcWidth, LOGO_HEIGHT2 / srcHeight);
  const width = srcWidth * scale;
  const height = srcHeight * scale;
  return { x: (LOGO_WIDTH2 - width) / 2, y: (LOGO_HEIGHT2 - height) / 2, width, height };
}
function rgbaToLogo(rgba, { dither = false } = {}) {
  const pixels = LOGO_WIDTH2 * LOGO_HEIGHT2;
  if (rgba.length !== pixels * 4) throw new Error("Image must be 160 x 128 RGBA.");
  const levels = [31, 63, 31];
  const work2 = new Float32Array(pixels * 3);
  for (let pixel = 0; pixel < pixels; pixel++) {
    for (let channel = 0; channel < 3; channel++) work2[pixel * 3 + channel] = rgba[pixel * 4 + channel];
  }
  const out = new Uint8Array(LOGO_BYTES2);
  const spread = (x, y, channel, amount) => {
    if (x < 0 || x >= LOGO_WIDTH2 || y >= LOGO_HEIGHT2) return;
    work2[(y * LOGO_WIDTH2 + x) * 3 + channel] += amount;
  };
  for (let y = 0; y < LOGO_HEIGHT2; y++) {
    for (let x = 0; x < LOGO_WIDTH2; x++) {
      const pixel = y * LOGO_WIDTH2 + x;
      const q = [0, 0, 0];
      for (let channel = 0; channel < 3; channel++) {
        const value2 = Math.min(255, Math.max(0, work2[pixel * 3 + channel]));
        q[channel] = Math.round(value2 * levels[channel] / 255);
        if (dither) {
          const error = value2 - q[channel] * 255 / levels[channel];
          spread(x + 1, y, channel, error * 7 / 16);
          spread(x - 1, y + 1, channel, error * 3 / 16);
          spread(x, y + 1, channel, error * 5 / 16);
          spread(x + 1, y + 1, channel, error / 16);
        }
      }
      const value = q[0] << 11 | q[1] << 5 | q[2];
      out[pixel * 2] = value >> 8;
      out[pixel * 2 + 1] = value & 255;
    }
  }
  return out;
}
function logoToRgba(bytes) {
  if (bytes.length !== LOGO_BYTES2) throw new Error(`Logo must be ${LOGO_BYTES2} bytes.`);
  const rgba = new Uint8ClampedArray(LOGO_WIDTH2 * LOGO_HEIGHT2 * 4);
  for (let pixel = 0; pixel < LOGO_WIDTH2 * LOGO_HEIGHT2; pixel++) {
    const value = bytes[pixel * 2] << 8 | bytes[pixel * 2 + 1];
    rgba[pixel * 4] = (value >> 11 & 31) * 255 / 31;
    rgba[pixel * 4 + 1] = (value >> 5 & 63) * 255 / 63;
    rgba[pixel * 4 + 2] = (value & 31) * 255 / 31;
    rgba[pixel * 4 + 3] = 255;
  }
  return rgba;
}
function logoFromBin(bytes) {
  if (bytes.length === LOGO_BYTES2) return bytes.slice();
  if (bytes.length > LOGO_BYTES2 && bytes.length % SECTOR2 === 0) return bytes.slice(0, LOGO_BYTES2);
  throw new Error("Use a 40,960-byte logo or a dump that starts at 0xA00000.");
}
function logoSectorPlan2(current, next) {
  if (current.length !== LOGO_BYTES2 || next.length !== LOGO_BYTES2) throw new Error("Both logos must be 40,960 bytes.");
  const plan = [];
  for (let offset = 0; offset < LOGO_BYTES2; offset += SECTOR2) {
    const old = current.subarray(offset, offset + SECTOR2);
    const fresh = next.subarray(offset, offset + SECTOR2);
    if (old.some((byte, index) => byte !== fresh[index])) {
      plan.push({ address: LOGO_ADDRESS2 + offset, offset, oldCrc: crc162(old), erasedTarget: fresh.every((byte) => byte === 255) });
    }
  }
  return plan;
}

// ../src/repo/dist/boot-logo/radio.mjs?v=usb3
var MAGIC3 = Uint8Array.of(80, 86, 79, 74, 72, 92, 20);
var IDENTITY2 = Uint8Array.of(84, 68, 72, 57, 255, 255, 255);
var SERVICE = "0000ff00-0000-1000-8000-00805f9b34fb";
var WRITE = "0000ff02-0000-1000-8000-00805f9b34fb";
var NOTIFY = "0000ff01-0000-1000-8000-00805f9b34fb";
var MAX_RETRIES2 = 5;
var ERASED_CRC2 = 57406;
var CHECK_EVERY2 = 16;
var USB_BUFFER_SIZE2 = 64 * 1024;
var sleep2 = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
var BulkUnsupported2 = class extends Error {
};
var Stopped2 = class extends Error {
};
var ResourceRadio2 = class {
  // write(bytes) sends one complete clone request.
  constructor({ write, log: log2 = () => {
  }, linkDelayMs = 1500, transport = "bluetooth" }) {
    this.write = write;
    this.log = log2;
    this.linkDelayMs = linkDelayMs;
    this.transport = transport;
    this.queue = [];
    this.wake = null;
    this.checksumMode = "auto";
    this.bulkSizeIndex = BULK_SIZES.indexOf(176);
    this.bulkActive = false;
    this.bulkPartial = null;
    this.bulkPackets = [];
    this.notificationSizes = [];
    this.stopRequested = false;
  }
  // Feed a Bluetooth notification or serial chunk. Bulk packets (B7 5A seq len) may arrive split
  // across notifications larger than the link MTU and are reassembled by
  // their length byte; everything else is reply bytes.
  receive(bytes) {
    let rest = bytes;
    if (this.bulkActive && this.notificationSizes.length < 64) this.notificationSizes.push(rest.length);
    while (rest.length) {
      if (this.bulkPartial) {
        const take = Math.min(rest.length, this.bulkPartial.bytes.length - this.bulkPartial.filled);
        this.bulkPartial.bytes.set(rest.subarray(0, take), this.bulkPartial.filled);
        this.bulkPartial.filled += take;
        rest = rest.subarray(take);
        if (this.bulkPartial.filled === this.bulkPartial.bytes.length) {
          this.bulkPackets.push(this.bulkPartial.bytes);
          this.bulkPartial = null;
        }
      } else if (this.bulkActive && rest.length >= BULK_HEADER && rest[0] === 183 && rest[1] === 90) {
        this.bulkPartial = { bytes: new Uint8Array(rest[3] + BULK_HEADER), filled: 0 };
      } else {
        this.queue.push(...rest);
        rest = rest.subarray(rest.length);
      }
    }
    if (this.wake) {
      const resolve = this.wake;
      this.wake = null;
      resolve();
    }
  }
  async readExact(length, timeoutMs = 2500) {
    const output = new Uint8Array(length);
    const deadline = Date.now() + timeoutMs;
    let offset = 0;
    while (offset < length) {
      while (this.queue.length && offset < length) output[offset++] = this.queue.shift();
      if (offset === length) break;
      const remaining = deadline - Date.now();
      if (remaining <= 0) throw new Error(`Timed out waiting for radio (${offset}/${length} bytes).`);
      await new Promise((resolve, reject) => {
        const timer = setTimeout(() => {
          this.wake = null;
          reject(new Error(`Timed out waiting for radio (${offset}/${length} bytes).`));
        }, remaining);
        this.wake = () => {
          clearTimeout(timer);
          resolve();
        };
      });
    }
    return output;
  }
  async send(bytes) {
    this.log(`write ${bytes.length} ${hex(bytes.subarray(0, 16))}`, "debug");
    await this.write(bytes);
  }
  async expectAck(label) {
    const reply = await this.readExact(1);
    if (reply[0] !== 6) throw new Error(`${label}: expected ACK 06, got ${hex(reply)}.`);
  }
  async enterProgramming() {
    this.queue = [];
    this.checksumMode = "auto";
    await this.send(MAGIC3);
    await this.expectAck("Handshake");
    await this.send(Uint8Array.of(2));
    let first = (await this.readExact(1))[0];
    for (let skipped = 0; first === 6 && skipped < 4; skipped++) first = (await this.readExact(1))[0];
    const ident = Uint8Array.of(first, ...await this.readExact(7));
    if (!IDENTITY2.every((byte, index) => ident[index] === byte) || ![78, 72, 71].includes(ident[7])) {
      throw new Error(`Unexpected TD-H9 identity: ${hex(ident)}.`);
    }
    await this.send(Uint8Array.of(6));
    await this.expectAck("Enter programming");
  }
  async leaveProgramming() {
    try {
      await this.send(Uint8Array.of(69));
    } catch {
    }
    await sleep2(300);
    this.queue = [];
  }
  async readBlock(address) {
    await this.send(Uint8Array.of(82, address >> 8, address & 255, BLOCK));
    const reply = await readBlockReply(address, BLOCK, this.checksumMode, (length) => this.readExact(length), async () => {
      try {
        return (await this.readExact(1, 150))[0];
      } catch (error) {
        if (error.message.startsWith("Timed out")) return null;
        throw error;
      }
    });
    this.checksumMode = reply.mode;
    return reply.data;
  }
  async selectBank(bank) {
    return parseStatus(await this.readBlock(statusAddress(bank)), bank);
  }
  // One status read: service version, flash ready, JEDEC ID, write state.
  async checkService() {
    await this.enterProgramming();
    try {
      return await this.selectBank(0);
    } finally {
      await this.leaveProgramming();
    }
  }
  checkStop() {
    if (this.stopRequested) throw new Stopped2("Stopped by user.");
  }
  // 32-byte reads (works on every service version; about 1 KiB/s).
  async readSlow(start, length, onProgress) {
    checkRange(start, length);
    const output = new Uint8Array(length);
    const began = performance.now();
    let offset = 0, bank = -1, retries = 0;
    await this.enterProgramming();
    try {
      while (offset < length) {
        this.checkStop();
        const chip = start + offset;
        const nextBank = Math.floor(chip / BANK_SIZE);
        try {
          if (bank !== nextBank) {
            const state = await this.selectBank(nextBank);
            if (!state.ready) throw new Error("Flash stopped reporting ready.");
            bank = nextBank;
          }
          output.set(await this.readBlock(dataAddress(chip)), offset);
        } catch (error) {
          if (this.stopRequested || error instanceof Stopped2 || ++retries > MAX_RETRIES2) throw error;
          this.log(`Retry ${retries} reading flash at 0x${chip.toString(16)}: ${error.message}`, "warn");
          await this.leaveProgramming();
          await this.enterProgramming();
          bank = -1;
          continue;
        }
        offset += BLOCK;
        retries = 0;
        if (offset % (16 * BLOCK) === 0 || offset === length) {
          onProgress(offset / length, offset / ((performance.now() - began) / 1e3));
        }
      }
    } finally {
      await this.leaveProgramming();
    }
    return { bytes: output, seconds: (performance.now() - began) / 1e3, method: "32-byte" };
  }
  // Bulk read: the radio streams up to 2 KiB per request from the cursor set
  // by the bank-select status read; every byte is matched to its report.
  // Select the bank for `pos`; in RAM mode also switch its cursor to RAM.
  async selectCursor(pos, ram) {
    await this.selectBank(pos / BANK_SIZE);
    if (!ram) return;
    const reply = parseBulkReply(await this.readBlock(RAM_SELECT_ADDRESS));
    if (!reply || reply.status !== 0 || reply.start !== pos) {
      throw new BulkUnsupported2(`This firmware has no RAM read (slot 19: ${reply ? reply.statusText : "no bulk reply"}).`);
    }
  }
  async readFast(start, length, onProgress, { ram = false } = {}) {
    if (start % BANK_SIZE) throw new BulkUnsupported2("Fast read needs a 32 KiB aligned start.");
    const output = new Uint8Array(length);
    const end = start + length;
    const began = performance.now();
    let pos = start, retries = 0, linkRequested = false, sizesChecked = false;
    this.notificationSizes = [];
    await this.enterProgramming();
    await this.selectCursor(pos, ram);
    const link = parseBulkReply(await this.readBlock(LINK_FIXED_ADDRESS));
    if (link) {
      linkRequested = link.status === 0;
      this.log(`Requested a fixed 15 ms, latency-0 link: ${link.statusText}.`, link.status === 0 ? "info" : "warn");
      await sleep2(this.linkDelayMs);
    }
    try {
      while (pos < end) {
        this.checkStop();
        try {
          this.bulkPackets = [];
          this.bulkPartial = null;
          this.bulkActive = true;
          const reply = parseBulkReply(await this.readBlock(bulkSlotAddress(this.bulkSizeIndex, false)));
          if (!reply) throw new BulkUnsupported2("This firmware has no bulk read.");
          if (!sizesChecked) {
            sizesChecked = true;
            const linkPayload = this.notificationSizes[0];
            if (linkPayload && linkPayload < BULK_SIZES[this.bulkSizeIndex] + BULK_HEADER) {
              const fitting = BULK_SIZES.findLastIndex((size) => size + BULK_HEADER <= linkPayload);
              if (fitting >= 0) {
                this.log(`Link payload is ${linkPayload} bytes; using ${BULK_SIZES[fitting]}-byte packets.`, "warn");
                this.bulkSizeIndex = fitting;
              }
            }
          }
          if (reply.count === 0 && reply.status === 6 && this.bulkSizeIndex > 0) {
            this.bulkSizeIndex--;
            continue;
          }
          if (reply.count === 0 && reply.status === 3) {
            await sleep2(30);
            continue;
          }
          if (reply.count === 0) throw new Error(`Bulk read: ${reply.statusText}`);
          if (reply.start !== pos) throw new Error(`Radio cursor at 0x${reply.start.toString(16)}, expected 0x${pos.toString(16)}.`);
          let data;
          try {
            data = assembleBulk(this.bulkPackets, reply, BULK_SIZES[this.bulkSizeIndex]);
          } catch (error) {
            if (/expected \d+\.$/.test(error.message) && this.bulkSizeIndex > 0) this.bulkSizeIndex--;
            throw error;
          }
          output.set(data.subarray(0, Math.min(data.length, end - pos)), pos - start);
          pos += data.length;
          if (!reply.cursorValid || reply.cursorRam !== ram || reply.cursor !== (pos & 16777215)) throw new Error("Radio cursor disagrees with the bytes received.");
          retries = 0;
          const doneBytes = Math.min(pos, end) - start;
          onProgress(doneBytes / length, doneBytes / ((performance.now() - began) / 1e3));
        } catch (error) {
          if (this.bulkPartial && this.bulkSizeIndex > 0) this.bulkSizeIndex--;
          this.bulkPartial = null;
          if (error instanceof BulkUnsupported2 || error instanceof Stopped2 || ++retries > MAX_RETRIES2) throw error;
          this.log(`Fast retry ${retries} at 0x${pos.toString(16)}: ${error.message}`, "warn");
          await this.leaveProgramming();
          await this.enterProgramming();
          pos = Math.floor(pos / BANK_SIZE) * BANK_SIZE;
          await this.selectCursor(pos, ram);
        }
      }
    } finally {
      this.bulkActive = false;
    }
    if (linkRequested) {
      const restored = parseBulkReply(await this.readBlock(LINK_STOCK_ADDRESS));
      this.log(`Restored stock link parameters: ${restored?.statusText ?? "no reply"}.`, "info");
    }
    await this.leaveProgramming();
    return { bytes: output, seconds: (performance.now() - began) / 1e3, method: "fast" };
  }
  // Research builds only: read RAM (32 KiB-aligned start, inside 0x00000-0x2FFFF).
  async readRam(start, length, onProgress = () => {
  }) {
    if (start % BANK_SIZE || length <= 0 || length % BLOCK || start + length > RAM_SIZE) {
      throw new Error("RAM reads need a 32 KiB-aligned start inside 0x00000-0x2FFFF.");
    }
    return this.readFast(start, length, onProgress, { ram: true });
  }
  // onProgress(fraction, bytesPerSecond)
  async readRange(start, length, onProgress = () => {
  }) {
    if (this.transport === "serial") return this.readSlow(start, length, onProgress);
    try {
      return await this.readFast(start, length, onProgress);
    } catch (error) {
      if (!(error instanceof BulkUnsupported2)) throw error;
      this.log(`${error.message} Using 32-byte reads.`, "warn");
      await this.leaveProgramming();
      return this.readSlow(start, length, onProgress);
    }
  }
  // Timing of each write (diagnostic): sending the request, then the wait
  // for the radio's 06. uploadPack logs a summary per sector.
  async sendWrite(frame) {
    const began = performance.now();
    await this.send(frame);
    const sent = performance.now();
    await this.expectAck("Write");
    (this.writeTimes ??= []).push([sent - began, performance.now() - sent]);
  }
  // Status read through the sector's own bank (S2 status bytes 12-19).
  async writeStatus(address) {
    const state = await this.selectBank(Math.floor(address / BANK_SIZE));
    if (state.version !== 2) throw new Error("This radio runs firmware without the boot-logo write service.");
    if (!state.ready) throw new Error("Flash is not ready.");
    return state.write;
  }
  async expectWrite(address, label, check) {
    const state = await this.writeStatus(address);
    if (state.result !== 0 || check && !check(state)) {
      throw new Error(`${label}: radio reports ${state.resultText} (pointer 0x${state.pointer.toString(16)}, CRC 0x${state.crc.toString(16)}).`);
    }
    return state;
  }
  // Rewrite the logo sectors that differ between `current` (read from this
  // radio) and `next`. Each erase proves the sector still holds `current`
  // (CRC); each 32-byte block is checked by the radio; the whole logo is read
  // back at the end. `current` is updated as sectors complete, so a stopped
  // write can be resumed by planning again. onProgress(fraction, phase).
  async writeLogo(current, next, onProgress = () => {
  }) {
    const plan = logoSectorPlan(current, next);
    if (!plan.length) return { sectors: 0, bytes: current };
    const ERASE_UNITS = 14, VERIFY_UNITS = 128;
    const writeUnits = plan.reduce((sum, entry) => sum + ERASE_UNITS + (entry.erasedTarget ? 0 : SECTOR / BLOCK), 0);
    const total = writeUnits + VERIFY_UNITS;
    let done = 0;
    const advance = (units, text) => {
      done += units;
      onProgress(done / total, text);
    };
    let armed = false;
    let linkRequested = false;
    await this.enterProgramming();
    try {
      const link = this.transport === "bluetooth" ? parseBulkReply(await this.readBlock(LINK_FIXED_ADDRESS)) : null;
      if (link) {
        linkRequested = link.status === 0;
        this.log(`Requested a fixed 15 ms, latency-0 link for writing: ${link.statusText}.`, link.status === 0 ? "info" : "warn");
        await sleep2(this.linkDelayMs);
      }
      for (const [index, entry] of plan.entries()) {
        this.checkStop();
        const label = `0x${entry.address.toString(16)}`;
        const where = `Sector ${index + 1} of ${plan.length}`;
        advance(0, `${where}: erasing`);
        await this.sendWrite(controlFrame(OP.erase, entry.address, entry.oldCrc));
        await this.expectWrite(entry.address, `Erase ${label}`, (state) => state.crc === ERASED_CRC2);
        current.fill(255, entry.offset, entry.offset + SECTOR);
        advance(ERASE_UNITS, `${where}: erased`);
        if (entry.erasedTarget) continue;
        const data = next.subarray(entry.offset, entry.offset + SECTOR);
        await this.sendWrite(controlFrame(OP.program, entry.address));
        armed = true;
        await this.expectWrite(entry.address, `Begin ${label}`, (state) => state.programming && state.pointer === entry.address);
        for (let offset = 0; offset < SECTOR; offset += BLOCK) {
          await this.sendWrite(dataFrame(data.subarray(offset, offset + BLOCK)));
          if (offset / BLOCK % CHECK_EVERY2 === CHECK_EVERY2 - 1) {
            await this.expectWrite(
              entry.address,
              `Program ${label}+0x${(offset + BLOCK - CHECK_EVERY2 * BLOCK).toString(16)}..0x${(offset + BLOCK).toString(16)}`,
              (state) => state.pointer === entry.address + offset + BLOCK && state.programming === offset + BLOCK < SECTOR
            );
          }
          advance(1, `${where}: ${offset + BLOCK} of ${SECTOR} bytes`);
        }
        armed = false;
        current.set(data, entry.offset);
      }
    } catch (error) {
      if (armed) {
        try {
          await this.sendWrite(controlFrame(OP.disarm));
        } catch {
        }
      }
      if (linkRequested) {
        try {
          await this.readBlock(LINK_STOCK_ADDRESS);
        } catch {
        }
      }
      await this.leaveProgramming();
      throw error;
    }
    await this.leaveProgramming();
    const check = await this.readRange(LOGO_ADDRESS, LOGO_BYTES, (fraction) => onProgress((writeUnits + fraction * VERIFY_UNITS) / total, "Verifying the whole logo"));
    const differing = check.bytes.reduce((count, byte, index) => count + (byte !== next[index]), 0);
    if (differing) throw new Error(`Read-back differs from the new logo in ${differing} bytes.`);
    current.set(check.bytes);
    return { sectors: plan.length, bytes: check.bytes };
  }
};
async function connectBluetooth({ log: log2 = () => {
}, onDisconnect = () => {
} } = {}) {
  if (!navigator.bluetooth) throw new Error("Web Bluetooth is unavailable. Use desktop Chrome or Edge over HTTPS.");
  const device2 = await navigator.bluetooth.requestDevice({ filters: [{ namePrefix: "TD-H9" }], optionalServices: [SERVICE] });
  device2.addEventListener("gattserverdisconnected", onDisconnect);
  try {
    const server = await device2.gatt.connect();
    const service = await server.getPrimaryService(SERVICE);
    const writer = await service.getCharacteristic(WRITE);
    const reader = await service.getCharacteristic(NOTIFY);
    const radio = new ResourceRadio2({
      log: log2,
      write: (bytes) => {
        if (!device2.gatt.connected) throw new Error("Radio disconnected.");
        return writer.properties.write ? writer.writeValueWithResponse(bytes) : writer.writeValueWithoutResponse(bytes);
      }
    });
    reader.addEventListener("characteristicvaluechanged", (event) => {
      const view = event.target.value;
      radio.receive(new Uint8Array(view.buffer, view.byteOffset, view.byteLength));
    });
    await reader.startNotifications();
    return { radio, name: device2.name || "TD-H9", disconnect: () => device2.gatt.connected && device2.gatt.disconnect() };
  } catch (error) {
    if (device2.gatt.connected) device2.gatt.disconnect();
    throw error;
  }
}

// ../src/repo/dist/boot-logo/logo-tool.mjs?v=20261109b
var MARKUP = `
  <ol class="instructions" data-id="instructions">
    <li>Install <strong>H9 Toolbox Firmware</strong> on the radio and power it on normally.</li>
    <li>Turn on the radio\u2019s Bluetooth programming mode, then click Connect and choose it from the browser\u2019s device list.</li>
  </ol>
  <div class="controls" data-id="connectRow"><button class="button primary-button" data-id="connect">Connect Bluetooth</button><button class="button ghost" data-id="disconnect" disabled>Disconnect</button><span class="chip" data-id="state">Disconnected</span></div>
  <div class="logo-pair">
    <figure><canvas data-id="current" width="160" height="128"></canvas><figcaption>On the radio <span data-id="currentInfo">\xB7 not read yet</span></figcaption></figure>
    <figure><canvas data-id="next" width="160" height="128"></canvas><figcaption>New logo <span data-id="nextInfo">\xB7 choose an image</span></figcaption></figure>
  </div>
  <div class="controls"><button class="button ghost" data-id="read" disabled>Read current logo</button><button class="button ghost" data-id="save" disabled>Save current logo (.bin)</button></div>
  <div class="logo-options">
    <label>Image (PNG, JPG, or a saved logo .bin)<input data-id="file" type="file" accept="image/png,image/jpeg,image/webp,image/gif,image/bmp,.bin,application/octet-stream"></label>
    <label>Fit<select data-id="fit"><option value="contain" selected>Whole image, bars around it</option><option value="cover">Fill the screen, crop edges</option><option value="stretch">Stretch to fill</option></select></label>
    <label>Background<input data-id="background" type="color" value="#000000"></label>
    <label class="confirm"><input data-id="dither" type="checkbox" checked><span>Smooth gradients (dither; best for photos)</span></label>
    <label class="confirm"><input data-id="sharp" type="checkbox"><span>Sharp pixels (pixel art)</span></label>
  </div>
  <p class="fine">The preview shows exactly what the radio will display: 160 \xD7 128 pixels in its 16-bit colour. Writing starts only after you save the current logo, so you can always put it back by choosing that .bin.</p>
  <div class="controls"><button class="button write-button" data-id="write" disabled>Write logo to radio</button><button class="button ghost" data-id="stop" disabled>Stop after this sector</button></div>
  <div class="progress-wrap"><div class="progress-track"><div data-id="bar"></div></div><span data-id="progressText">Idle</span></div>
  <div class="result-panel" data-id="result" role="status" hidden></div>
`;
function formatDuration(seconds) {
  const whole = Math.max(1, Math.ceil(seconds));
  if (whole < 90) return `${whole} s`;
  return `${Math.floor(whole / 60)} min ${String(whole % 60).padStart(2, "0")} s`;
}
async function digest(bytes) {
  const hash = await crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(hash), (value) => value.toString(16).padStart(2, "0")).join("");
}
async function imageToRgba(file, { fit, background, sharp }) {
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    throw new Error("This browser could not decode that image. Use a PNG or JPG.");
  }
  const rect = fitRect(bitmap.width, bitmap.height, fit);
  let source = bitmap, width = bitmap.width, height = bitmap.height;
  while (!sharp && (width > rect.width * 2 || height > rect.height * 2)) {
    width = Math.max(Math.ceil(width / 2), Math.ceil(rect.width));
    height = Math.max(Math.ceil(height / 2), Math.ceil(rect.height));
    const step = new OffscreenCanvas(width, height);
    const context2 = step.getContext("2d");
    context2.imageSmoothingQuality = "high";
    context2.drawImage(source, 0, 0, width, height);
    source = step;
  }
  const canvas = new OffscreenCanvas(LOGO_WIDTH2, LOGO_HEIGHT2);
  const context = canvas.getContext("2d");
  context.fillStyle = background;
  context.fillRect(0, 0, LOGO_WIDTH2, LOGO_HEIGHT2);
  context.imageSmoothingEnabled = !sharp;
  context.imageSmoothingQuality = "high";
  context.drawImage(source, rect.x, rect.y, rect.width, rect.height);
  bitmap.close();
  return context.getImageData(0, 0, LOGO_WIDTH2, LOGO_HEIGHT2).data;
}
function mountLogoTool(root, { onStatus = () => {
}, connection = null } = {}) {
  root.innerHTML = MARKUP;
  const el = (id) => root.querySelector(`[data-id="${id}"]`);
  let ownSession = null, busy2 = false, current = null, next = null, nextSource = null, saved = false;
  const getSession = () => connection ? connection.session() : ownSession;
  if (connection) {
    el("instructions").hidden = true;
    el("connectRow").hidden = true;
  }
  const status2 = (message, error = false) => onStatus(message, error);
  function draw(id, bytes) {
    el(id).getContext("2d").putImageData(new ImageData(logoToRgba(bytes), LOGO_WIDTH2, LOGO_HEIGHT2), 0, 0);
  }
  function markVerified(verified) {
    el("current").classList.toggle("verified", verified);
    root.querySelector(".verified-badge")?.remove();
    if (verified) {
      const badge = document.createElement("span");
      badge.className = "verified-badge";
      badge.textContent = "Verified on radio";
      el("current").nextElementSibling.append(badge);
    }
  }
  function showResult(result) {
    const panel = el("result");
    panel.hidden = !result;
    if (!result) return;
    panel.classList.toggle("failed", Boolean(result.failed));
    const title = document.createElement("strong");
    title.textContent = result.title;
    const body = document.createElement("div");
    const lead = document.createElement("p");
    lead.textContent = result.text;
    body.append(lead);
    if (result.steps) {
      const list = document.createElement("ol");
      for (const step of result.steps) {
        const item = document.createElement("li");
        item.textContent = step;
        list.append(item);
      }
      body.append(list);
    }
    panel.replaceChildren(title, body);
    panel.scrollIntoView({ behavior: "smooth", block: "center" });
  }
  function progress(fraction, text) {
    el("bar").style.width = `${Math.round(fraction * 100)}%`;
    el("progressText").textContent = text;
  }
  function timed(began) {
    return (fraction, text) => {
      const elapsed = (performance.now() - began) / 1e3;
      const left = fraction > 0.02 && fraction < 1 && elapsed >= 2 ? ` \xB7 about ${formatDuration(elapsed * (1 - fraction) / fraction)} left` : "";
      progress(fraction, `${Math.floor(fraction * 100)}% \xB7 ${text}${left}`);
    };
  }
  async function describe(bytes) {
    const hash = await digest(bytes);
    return `\xB7 SHA-256 ${hash.slice(0, 12)}\u2026${hash === STOCK_LOGO_SHA256 ? " (stock TIDRADIO logo)" : ""}`;
  }
  function refresh2() {
    const connected = Boolean(getSession()) && !(!busy2 && connection?.blocked?.());
    el("connect").disabled = busy2 || connected;
    el("disconnect").disabled = busy2 || !connected;
    el("read").disabled = busy2 || !connected;
    el("save").disabled = busy2 || !current;
    el("write").disabled = busy2 || !connected || !current || !next || !saved;
    el("stop").disabled = !busy2;
    for (const id of ["file", "fit", "background", "dither", "sharp"]) el(id).disabled = busy2;
    el("write").title = !current ? "Read the current logo first." : !saved ? "Save the current logo first." : !next ? "Choose a new image." : "";
  }
  async function run(task) {
    busy2 = true;
    connection?.onBusy?.(true);
    refresh2();
    try {
      await task();
    } finally {
      busy2 = false;
      connection?.onBusy?.(false);
      refresh2();
    }
  }
  async function readCurrent() {
    const began = performance.now();
    const report = timed(began);
    const result = await getSession().radio.readRange(LOGO_ADDRESS2, LOGO_BYTES2, (fraction, rate) => report(fraction, `Reading the current logo \xB7 ${(rate / 1024).toFixed(1)} KiB/s`));
    current = result.bytes;
    draw("current", current);
    el("currentInfo").textContent = await describe(current);
    markVerified(false);
    progress(1, `100% \xB7 Read the current logo in ${formatDuration(result.seconds)}`);
    status2(`Read the current boot logo (${result.method === "fast" ? "fast" : "32-byte"} read, ${formatDuration(result.seconds)}). Save it before writing a new one.`);
    await prepare();
  }
  async function prepare() {
    if (!nextSource) return;
    const file = nextSource;
    if (/\.bin$/i.test(file.name)) {
      next = logoFromBin(new Uint8Array(await file.arrayBuffer()));
    } else {
      const rgba = await imageToRgba(file, { fit: el("fit").value, background: el("background").value, sharp: el("sharp").checked });
      next = rgbaToLogo(rgba, { dither: el("dither").checked });
    }
    draw("next", next);
    const plan = current ? logoSectorPlan2(current, next) : null;
    el("nextInfo").textContent = `${await describe(next)}${plan ? ` \xB7 ${plan.length} of 10 sectors change` : ""}`;
  }
  el("connect").addEventListener("click", () => run(async () => {
    try {
      ownSession = await connectBluetooth({
        log: (message, level) => {
          if (level !== "debug") console[level === "warn" ? "warn" : "info"]("[boot-logo]", message);
        },
        onDisconnect: () => {
          ownSession = null;
          el("state").textContent = "Disconnected";
          status2("Radio disconnected.");
          refresh2();
        }
      });
      el("state").textContent = `Connected \xB7 ${ownSession.name}`;
      saved = false;
      const service = await ownSession.radio.checkService();
      if (service.version !== 2) throw new Error("This radio\u2019s firmware cannot write the boot logo. Install H9 Toolbox Firmware first.");
      if (!service.ready) throw new Error("The radio has not finished starting its resource flash. Power-cycle it and connect again.");
      status2(`Connected to ${ownSession.name}; the boot-logo service answered.`);
      await readCurrent();
    } catch (error) {
      if (error.name === "NotFoundError") {
        status2("No radio chosen.");
        return;
      }
      ownSession?.disconnect();
      ownSession = null;
      el("state").textContent = "Disconnected";
      status2(/No resource service/.test(error.message) ? "This radio\u2019s firmware has no boot-logo service. Install H9 Toolbox Firmware first." : error.message, true);
    }
  }));
  el("disconnect").addEventListener("click", () => {
    ownSession?.disconnect();
    ownSession = null;
    el("state").textContent = "Disconnected";
    refresh2();
  });
  el("read").addEventListener("click", () => run(async () => {
    try {
      await readCurrent();
    } catch (error) {
      progress(0, "Read stopped");
      status2(`Logo read failed: ${error.message}`, true);
    }
  }));
  el("save").addEventListener("click", async () => {
    const url = URL.createObjectURL(new Blob([current], { type: "application/octet-stream" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = `td-h9-boot-logo-${(await digest(current)).slice(0, 8)}.bin`;
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 6e4);
    saved = true;
    status2("Current logo download started. Keep that .bin: choosing it as the new image puts this logo back.");
    refresh2();
  });
  const choose = () => run(async () => {
    nextSource = el("file").files[0] ?? null;
    if (!nextSource) {
      next = null;
      return;
    }
    try {
      await prepare();
      status2(`Prepared ${nextSource.name} for the radio.`);
    } catch (error) {
      next = null;
      el("nextInfo").textContent = "\xB7 not usable";
      status2(error.message, true);
    }
  });
  for (const id of ["file", "fit", "background", "dither", "sharp"]) el(id).addEventListener("change", choose);
  el("stop").addEventListener("click", () => {
    const active = getSession();
    if (active) active.radio.stopRequested = true;
    el("stop").disabled = true;
  });
  el("write").addEventListener("click", () => run(async () => {
    const began = performance.now();
    const session = getSession();
    session.radio.stopRequested = false;
    showResult(null);
    try {
      const result = await session.radio.writeLogo(current, next, timed(began));
      draw("current", current);
      el("currentInfo").textContent = await describe(current);
      el("nextInfo").textContent = `${await describe(next)} \xB7 0 of 10 sectors change`;
      const seconds = formatDuration((performance.now() - began) / 1e3);
      progress(1, `100% \xB7 ${result.sectors ? `${result.sectors} sectors written and the whole logo verified` : "The radio already shows this logo"} in ${seconds}`);
      markVerified(true);
      showResult(result.sectors ? {
        title: "Boot logo written and verified",
        text: `${result.sectors} of 10 logo sectors were rewritten, then all 40,960 bytes were read back from the radio and match the new logo exactly (${seconds}).`,
        steps: ["Power-cycle the radio: the new logo appears at startup.", "To go back, choose the .bin you saved and write again."]
      } : { title: "The radio already shows this logo", text: "Every byte on the radio already matches; nothing was written." });
      status2(result.sectors ? "Boot logo written and verified. Power-cycle the radio to see it." : "The radio already holds this logo; nothing was written.");
    } catch (error) {
      el("progressText").textContent = `Stopped: ${error.message}`;
      if (error instanceof Stopped2) {
        draw("current", current);
        el("nextInfo").textContent = `${await describe(next)} \xB7 ${logoSectorPlan2(current, next).length} of 10 sectors still change`;
        status2("Stopped between sectors. The radio shows part of each logo; click Write again to finish, or choose your saved .bin to go back.");
        showResult({
          failed: true,
          title: "Logo write stopped",
          text: "Stopped cleanly between sectors, so the radio now shows part of each logo.",
          steps: ["Click Write logo to radio to finish.", "Or choose the .bin you saved to go back."]
        });
      } else {
        current = null;
        el("currentInfo").textContent = "\xB7 read again before resuming";
        status2(`Logo write stopped: ${error.message} Click Read current logo, then Write to resume (or choose your saved .bin to go back).`, true);
        showResult({
          failed: true,
          title: "Logo write did not finish",
          text: error.message,
          steps: ["Reconnect to the radio if needed.", "Click Read current logo, then Write logo to radio to resume.", "Or choose the .bin you saved to go back."]
        });
      }
    }
  }));
  refresh2();
  return {
    refresh: refresh2,
    // A different radio: forget its logo and require a fresh save.
    reset() {
      current = null;
      saved = false;
      markVerified(false);
      el("currentInfo").textContent = "\xB7 not read yet";
      showResult(null);
      refresh2();
    }
  };
}

// ../src/repo/dist/app.js
var $ = (id) => document.getElementById(id);
var guide = $("programmerGuide");
var slides = [...guide.querySelectorAll(".guide-slide")];
var stepIndicators = [...guide.querySelectorAll(".guide-steps li")];
var nextLabels = ["Read & back up \u2192", "Edit channels \u2192", "Radio settings \u2192", "Review changes \u2192"];
var MEM_SIZE = 12608;
var BLOCK3 = 32;
var IMAGE_SIZE3 = MEM_SIZE + 8;
var MAGIC4 = Uint8Array.of(80, 86, 79, 74, 72, 92, 20);
var PROFILES = [
  { name: "TD-H9 / FF00", service: "0000ff00-0000-1000-8000-00805f9b34fb", write: "0000ff02-0000-1000-8000-00805f9b34fb", notify: "0000ff01-0000-1000-8000-00805f9b34fb" },
  { name: "Nordic UART", service: "6e400001-b5a3-f393-e0a9-e50e24dcca9e", write: "6e400002-b5a3-f393-e0a9-e50e24dcca9e", notify: "6e400003-b5a3-f393-e0a9-e50e24dcca9e" },
  { name: "HM-10 / FFE0", service: "0000ffe0-0000-1000-8000-00805f9b34fb", write: "0000ffe1-0000-1000-8000-00805f9b34fb", notify: "0000ffe1-0000-1000-8000-00805f9b34fb" },
  { name: "Feasycom / FFF0", service: "0000fff0-0000-1000-8000-00805f9b34fb", write: "0000fff2-0000-1000-8000-00805f9b34fb", notify: "0000fff1-0000-1000-8000-00805f9b34fb" }
];
var modeNames2 = { 78: "Normal", 72: "HAM", 71: "GMRS" };
var device = null;
var writeChar = null;
var notifyChar = null;
var usbSession = null;
var sparseSerialWrites = false;
var radioBackup = null;
var baseline = null;
var edited = null;
var originalBackup = null;
var baselineLongNames = null;
var editedLongNames = /* @__PURE__ */ new Map();
var backupSaved = false;
var selectedChannel = null;
var txManuallyEdited = false;
var directionAuto = false;
var customShift = null;
var busy = false;
var incoming = [];
var incomingWake = null;
var readReplyMode = "auto";
var RW_FREQ_ORIGIN = 9437184;
var resourceRadio = null;
var toolbox = null;
var logoTool = null;
var logoBusy = false;
var currentStep = 0;
var sharedChannels = null;
var creatingChannelShare = false;
function refreshNavigation(connected) {
  const onLastStep = currentStep === slides.length - 1;
  $("previousStep").disabled = busy || currentStep === 0;
  $("nextStep").hidden = onLastStep;
  $("nextStep").disabled = busy || onLastStep || currentStep === 1 && !edited;
  $("nextStep").textContent = currentStep === 0 && !connected ? "Open a backup \u2192" : nextLabels[currentStep] ?? "";
  $("reconnectStep").hidden = !onLastStep || connected && (!usbSession || sparseSerialWrites);
  $("reconnectStep").disabled = busy;
  $("reconnectStep").textContent = connected ? "Change connection \u2192" : "Connect radio \u2192";
  $("writeDisconnected").hidden = connected;
  $("usbWriteUnavailable").hidden = !(usbSession && !sparseSerialWrites);
}
function showStep(index) {
  if (index < 0 || index >= slides.length) return;
  slides[currentStep].hidden = true;
  currentStep = index;
  slides[currentStep].hidden = false;
  stepIndicators.forEach((step, i) => {
    step.classList.toggle("past", i < currentStep);
    if (i === currentStep) step.setAttribute("aria-current", "step");
    else step.removeAttribute("aria-current");
  });
  refresh();
  $(slides[currentStep].getAttribute("aria-labelledby")).focus();
}
function log(message) {
  const item = document.createElement("li");
  item.textContent = `${(/* @__PURE__ */ new Date()).toLocaleTimeString()} \xB7 ${message}`;
  $("log").prepend(item);
  while ($("log").children.length > 45) $("log").lastChild.remove();
}
function radioLog(message, level) {
  if (level !== "debug") log(message);
}
function status(message, error = false) {
  $("status").hidden = false;
  $("status").textContent = message;
  $("status").classList.toggle("error-status", error);
  log(message);
}
function hex3(bytes) {
  return [...bytes].map((b) => b.toString(16).padStart(2, "0")).join(" ");
}
function same(a, b) {
  return a.length === b.length && a.every((n, i) => n === b[i]);
}
function serviceUuid(value) {
  const raw = value.trim().toLowerCase();
  if (/^[0-9a-f]{4}$/.test(raw)) return `0000${raw}-0000-1000-8000-00805f9b34fb`;
  if (/^[0-9a-f]{8}$/.test(raw)) return `${raw}-0000-1000-8000-00805f9b34fb`;
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(raw)) return raw;
  throw new Error("Enter a 16-bit, 32-bit, or full 128-bit service UUID.");
}
function selectedProfiles() {
  const choice = $("profile").value;
  return choice === "auto" || choice === "custom" ? PROFILES : [PROFILES[{ h9: 0, nordic: 1, hm10: 2, feasycom: 3 }[choice]]];
}
function connectedName() {
  return usbSession?.name ?? (device?.gatt?.connected && writeChar && notifyChar ? device.name || "TD-H9" : "");
}
function refresh() {
  const name = connectedName();
  const connected = !!name;
  refreshNavigation(connected);
  $("connection").classList.toggle("connected", connected);
  $("connection").innerHTML = `<i></i> ${connected ? "Connected to " + escapeHtml(name) : "Disconnected"}`;
  $("connect").disabled = busy || connected || !navigator.bluetooth;
  $("connectUsb").disabled = busy || connected || !navigator.serial;
  $("bluetoothUnavailable").hidden = !!navigator.bluetooth;
  $("usbUnavailable").hidden = !!navigator.serial;
  $("disconnect").disabled = busy || !connected;
  $("read").disabled = busy || !connected;
  $("read").hidden = !connected || busy;
  $("save").disabled = busy || !baseline;
  $("connectedBackup").hidden = !radioBackup;
  $("useConnectedImage").disabled = busy;
  $("saveConnectedBackup").disabled = busy;
  $("openFile").disabled = busy;
  $("exportJson").disabled = busy || !edited;
  $("exportArchive").disabled = busy || !edited;
  $("exportImg").disabled = busy || !edited;
  $("search").disabled = !edited;
  $("showAll").disabled = !edited;
  $("createChannel").disabled = busy || !edited;
  $("newChannelNumber").disabled = busy || !edited;
  $("exportChannels").disabled = busy || !edited;
  $("openChannels").disabled = busy || !edited;
  $("shareChannels").disabled = busy || creatingChannelShare || !edited;
  refreshIncomingShare();
  $("applySettings").disabled = busy || !edited;
  $("riskAcknowledged").disabled = busy || !edited;
  const count = edited && baseline ? changedBlocks().length : 0;
  const longNames = pendingLongNames().filter((change) => !change.implicit).length;
  const summaries = [
    count ? `${count} changed block${count === 1 ? "" : "s"}` : "",
    longNames ? `${longNames} long name${longNames === 1 ? "" : "s"}` : ""
  ].filter(Boolean);
  $("changeCount").textContent = summaries.join(" \xB7 ") || "No changes";
  $("write").disabled = busy || !connected || usbSession && !sparseSerialWrites || !$("riskAcknowledged").checked || !count && !longNames;
  $("radioMode").textContent = edited ? `${modeName(edited)} image` : "No image";
  $("logoCard").hidden = !(toolbox && connected);
  $("toolboxNote").hidden = !toolbox;
  if (toolbox) $("toolboxNote").innerHTML = "<strong>H9 Toolbox Firmware detected.</strong> The final step includes the boot logo tool.";
  logoTool?.refresh();
  $("imageInfo").textContent = edited ? `${IMAGE_SIZE3.toLocaleString()} bytes \xB7 ${modeName(edited)} \xB7 ${backupSaved ? "Original backup saved" : "Original backup available to save"}` : "No radio image loaded.";
}
function escapeHtml(str2) {
  return str2.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
function modeName(image) {
  return modeNames2[image[7]] || "Unknown";
}
function validateImage(bytes) {
  if (bytes.length !== IMAGE_SIZE3) throw new Error(`Expected ${IMAGE_SIZE3} bytes, got ${bytes.length}.`);
  if (!same(bytes.slice(0, 7), Uint8Array.of(84, 68, 72, 57, 255, 255, 255)) || !modeNames2[bytes[7]]) throw new Error("This is not a TD-H9 Normal, HAM, or GMRS image.");
}
function onNotification(event) {
  if (event.target !== notifyChar) return;
  const bytes = new Uint8Array(event.target.value.buffer, event.target.value.byteOffset, event.target.value.byteLength);
  resourceRadio?.receive(bytes.slice());
  receiveCloneBytes(bytes);
}
function receiveCloneBytes(bytes) {
  incoming.push(...bytes);
  if (incomingWake) {
    incomingWake();
    incomingWake = null;
  }
}
async function readExact(length, timeoutMs = 2500) {
  const out = new Uint8Array(length);
  let at = 0;
  const deadline = Date.now() + timeoutMs;
  while (at < length) {
    if (!connectedName()) throw new Error("Radio disconnected.");
    while (incoming.length && at < length) out[at++] = incoming.shift();
    if (at === length) break;
    const remaining = deadline - Date.now();
    if (remaining <= 0) throw new Error(`Radio timed out (${at}/${length} bytes). Check the read-reply option if it stops at 36/37 bytes.`);
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        incomingWake = null;
        reject(new Error(`Radio timed out (${at}/${length} bytes). Check the read-reply option if it stops at 36/37 bytes.`));
      }, remaining);
      incomingWake = () => {
        clearTimeout(timer);
        resolve();
      };
    });
  }
  return out;
}
async function send(bytes) {
  if (usbSession) return usbSession.radio.write(bytes);
  if (!writeChar) throw new Error("Radio disconnected.");
  if (writeChar.properties.write) await writeChar.writeValueWithResponse(bytes);
  else await writeChar.writeValueWithoutResponse(bytes);
}
async function expectAck(what) {
  const ack = await readExact(1);
  if (ack[0] !== 6) throw new Error(`${what}: expected ACK (06), received ${hex3(ack)}.`);
}
async function enterProgramming() {
  incoming = [];
  readReplyMode = $("checksum").value;
  await send(MAGIC4);
  await expectAck("Handshake");
  try {
    await send(Uint8Array.of(2));
    let first = (await readExact(1))[0];
    for (let skipped = 0; first === 6 && skipped < 4; skipped++) first = (await readExact(1))[0];
    const ident = Uint8Array.of(first, ...await readExact(7));
    if (!same(ident.slice(0, 7), Uint8Array.of(84, 68, 72, 57, 255, 255, 255)) || !modeNames2[ident[7]]) throw new Error(`Unexpected radio identity: ${hex3(ident)}.`);
    await send(Uint8Array.of(6));
    await expectAck("Programming mode");
    log(`Radio identified: TD-H9 ${modeNames2[ident[7]]}.`);
    return ident;
  } catch (error) {
    await exitProgramming();
    throw error;
  }
}
async function exitProgramming() {
  try {
    if (connectedName()) await send(Uint8Array.of(69));
  } catch (error) {
    log(`Could not send exit command: ${error.message}`);
  }
}
async function readBlock(address) {
  const cmd = Uint8Array.of(82, address >> 8 & 255, address & 255, BLOCK3);
  await send(cmd);
  const previousMode = readReplyMode;
  const reply = await readBlockReply(address, BLOCK3, readReplyMode, readExact, async () => {
    try {
      return (await readExact(1, 150))[0];
    } catch (error) {
      if (error.message.startsWith("Radio timed out")) return null;
      throw error;
    }
  });
  readReplyMode = reply.mode;
  if (previousMode !== readReplyMode) log(`Read reply: ${readReplyMode === "yes" ? "37 bytes (checksum)" : "36 bytes (no checksum)"}.`);
  return reply.data;
}
async function writeBlock(address, bytes) {
  const checksum = bytes.reduce((sum, byte) => sum + byte & 255, 0);
  await send(Uint8Array.of(87, address >> 8 & 255, address & 255, BLOCK3, ...bytes, checksum));
  await expectAck(`Write at 0x${address.toString(16)}`);
}
var labelRadio = { readBlock, writeBlock };
async function probeCloneCapabilities() {
  try {
    return { ...await readCloneCapabilities(labelRadio), resync: false };
  } catch (error) {
    log(`Channel long-name probe did not respond (${error.message}).`);
    return { longNames: false, sparseSerialWrites: false, resync: true };
  }
}
async function readChannelLongNames(image) {
  const names = /* @__PURE__ */ new Map();
  const channels = [];
  for (let n = 1; n <= CHANNEL_COUNT; n++) if (readChannel(image, n).valid) channels.push(n);
  if (channels.length) startProgress("Reading channel long names");
  for (const [i, n] of channels.entries()) {
    names.set(n, await readLongName(labelRadio, n));
    showProgress(i + 1, channels.length);
  }
  return names;
}
async function probeToolbox() {
  try {
    const state = parseStatus2(await readBlock(statusAddress2(0)), 0);
    if (state.version !== 2 || !state.ready) return { status: null, resync: false };
    log("H9 Toolbox Firmware detected: boot-logo service ready.");
    return { status: state, resync: false };
  } catch (error) {
    return { status: null, resync: error.message.startsWith("Radio timed out") };
  }
}
async function fastImage(ident) {
  try {
    startProgress("Reading the radio (fast)");
    const result = await resourceRadio.readRange(RW_FREQ_ORIGIN, MEM_SIZE, (fraction) => showProgress(Math.round(fraction * MEM_SIZE), MEM_SIZE));
    const samples = [0, MEM_SIZE - BLOCK3, ...[0, 1].map(() => Math.floor(Math.random() * (MEM_SIZE / BLOCK3)) * BLOCK3)];
    await new Promise((resolve) => setTimeout(resolve, 300));
    await enterProgramming();
    try {
      for (const address of samples) {
        const normal = await readBlock(address);
        if (!same(normal, result.bytes.subarray(address, address + BLOCK3))) throw new Error(`fast and normal reads differ at 0x${address.toString(16)}`);
      }
    } finally {
      await exitProgramming();
    }
    const image = new Uint8Array(IMAGE_SIZE3);
    image.set(ident);
    image.set(result.bytes, 8);
    log(`Fast read: ${MEM_SIZE.toLocaleString()} bytes in ${result.seconds.toFixed(1)} s; ${samples.length} blocks match the normal read.`);
    return image;
  } catch (error) {
    log(`Fast read not used (${error.message}); using the standard read.`);
    await exitProgramming();
    return null;
  }
}
var progressStep = { label: "", began: 0 };
function startProgress(label) {
  progressStep = { label, began: performance.now() };
  showProgress(0, 1);
}
function formatDuration2(seconds) {
  const whole = Math.max(1, Math.ceil(seconds));
  return whole < 90 ? `${whole} s` : `${Math.floor(whole / 60)} min ${String(whole % 60).padStart(2, "0")} s`;
}
function showProgress(done, total) {
  $("progressWrap").hidden = false;
  const percent = Math.round(done * 100 / total);
  const elapsed = (performance.now() - progressStep.began) / 1e3;
  const parts = [`${percent}%`];
  if (progressStep.label) parts.push(progressStep.label);
  if (done >= total && done > 0) parts.push(`done in ${formatDuration2(elapsed)}`);
  else if (done > 0 && elapsed >= 2) parts.push(`about ${formatDuration2(elapsed * (total - done) / done)} left`);
  $("progressBar").style.width = `${percent}%`;
  $("progressLabel").textContent = parts.join(" \xB7 ");
}
async function work(fn) {
  if (busy) return;
  busy = true;
  refresh();
  try {
    await fn();
  } catch (error) {
    status(error.message || String(error), true);
  } finally {
    busy = false;
    refresh();
  }
}
async function connectBluetooth2() {
  if (!navigator.bluetooth) throw new Error("Web Bluetooth is unavailable here. Open this page in Chrome or Edge over HTTPS.");
  let profiles = selectedProfiles();
  const extra = $("customUuid").value.trim();
  const extraUuid = extra ? serviceUuid(extra) : null;
  if ($("profile").value === "custom" && !extraUuid) throw new Error("Enter the custom service UUID first.");
  const optionalServices = [.../* @__PURE__ */ new Set([...profiles.map((p) => p.service), ...extraUuid ? [extraUuid] : []])];
  status("Choose your TD-H9 in the Bluetooth device picker.");
  device = await navigator.bluetooth.requestDevice({ filters: [{ namePrefix: "TD-H9" }], optionalServices });
  device.addEventListener("gattserverdisconnected", bluetoothDisconnected);
  const server = await device.gatt.connect();
  let services;
  try {
    services = await server.getPrimaryServices();
  } catch (error) {
    server.disconnect();
    throw new Error(`Could not discover approved BLE services: ${error.message}`);
  }
  log(`Visible services: ${services.map((s) => s.uuid).join(", ") || "none"}.`);
  let pair = null;
  for (const profile of profiles) {
    const service = services.find((s) => s.uuid.toLowerCase() === profile.service);
    if (!service) continue;
    const chars = await service.getCharacteristics();
    const tx = chars.find((c) => c.uuid.toLowerCase() === profile.write && (c.properties.write || c.properties.writeWithoutResponse));
    const rx = chars.find((c) => c.uuid.toLowerCase() === profile.notify && (c.properties.notify || c.properties.indicate));
    if (tx && rx) {
      pair = { tx, rx, name: profile.name };
      break;
    }
  }
  if (!pair && extraUuid) {
    const service = services.find((s) => s.uuid.toLowerCase() === extraUuid);
    if (service) {
      const chars = await service.getCharacteristics();
      const writers = chars.filter((c) => c.properties.write || c.properties.writeWithoutResponse);
      const readers = chars.filter((c) => c.properties.notify || c.properties.indicate);
      log(`Custom service characteristics: ${chars.map((c) => `${c.uuid} [${c.properties.write ? "W" : ""}${c.properties.writeWithoutResponse ? "w" : ""}${c.properties.notify ? "N" : ""}${c.properties.indicate ? "I" : ""}]`).join(", ")}.`);
      if (writers.length === 1 && readers.length === 1) pair = { tx: writers[0], rx: readers[0], name: "Custom UART" };
    }
  }
  if (!pair) {
    server.disconnect();
    throw new Error("No known UART write/notify pair found. Try another service UUID in Bluetooth options.");
  }
  writeChar = pair.tx;
  notifyChar = pair.rx;
  incoming = [];
  resourceRadio = new ResourceRadio({ write: send, log: radioLog });
  notifyChar.addEventListener("characteristicvaluechanged", onNotification);
  await notifyChar.startNotifications();
  status(`Connected to ${device.name || "TD-H9"} via ${pair.name}.`);
}
async function connectSerial() {
  status("Choose the TD-H9 serial port.");
  let session;
  session = await connectUsb({
    log: radioLog,
    onReceive: receiveCloneBytes,
    onDisconnect: () => {
      if (session && usbSession === session) finishDisconnect();
    }
  });
  usbSession = session;
  resourceRadio = session.radio;
}
function clearConnection() {
  device?.removeEventListener("gattserverdisconnected", bluetoothDisconnected);
  notifyChar?.removeEventListener("characteristicvaluechanged", onNotification);
  device = null;
  writeChar = null;
  notifyChar = null;
  usbSession = null;
  sparseSerialWrites = false;
  resourceRadio = null;
  toolbox = null;
  incoming = [];
  if (incomingWake) {
    incomingWake();
    incomingWake = null;
  }
  logoTool?.reset();
}
function finishDisconnect() {
  clearConnection();
  status("Radio disconnected.");
  refresh();
}
function bluetoothDisconnected(event) {
  if (event.target === device) finishDisconnect();
}
async function closeConnection() {
  const port = usbSession;
  const gatt = device?.gatt;
  clearConnection();
  if (port) await port.disconnect();
  else if (gatt?.connected) gatt.disconnect();
}
function startConnection(open) {
  return work(async () => {
    try {
      await open();
    } catch (error) {
      await closeConnection();
      throw error;
    }
    radioBackup = null;
    showStep(1);
    await readRadio();
  });
}
async function readRadio() {
  let entered = false;
  try {
    status(`Reading backup from ${connectedName()}\u2026`);
    startProgress("Reading the radio");
    let ident = await enterProgramming();
    entered = true;
    const began = performance.now();
    let image = null;
    const probe = await probeToolbox();
    if (probe.resync) {
      await exitProgramming();
      entered = false;
      await new Promise((resolve) => setTimeout(resolve, 300));
      ident = await enterProgramming();
      entered = true;
    }
    toolbox = probe.status;
    refresh();
    if (toolbox && !usbSession) {
      await exitProgramming();
      entered = false;
      await new Promise((resolve) => setTimeout(resolve, 300));
      image = await fastImage(ident);
      if (!image) {
        await new Promise((resolve) => setTimeout(resolve, 300));
        ident = await enterProgramming();
        entered = true;
      }
    }
    if (!image) {
      startProgress("Reading the radio");
      image = new Uint8Array(IMAGE_SIZE3);
      image.set(ident);
      for (let address = 0; address < MEM_SIZE; address += BLOCK3) {
        image.set(await readBlock(address), address + 8);
        if (address % (BLOCK3 * 8) === 0 || address + BLOCK3 === MEM_SIZE) {
          showProgress(address + BLOCK3, MEM_SIZE);
          await new Promise((resolve) => setTimeout(resolve, 0));
        }
      }
    }
    let names = null;
    if (toolbox) {
      try {
        if (!entered) {
          await new Promise((resolve) => setTimeout(resolve, 300));
          const nameIdent = await enterProgramming();
          entered = true;
          if (!same(nameIdent, ident)) throw new Error("Radio changed before reading channel long names.");
        }
        const capabilities = await probeCloneCapabilities();
        sparseSerialWrites = capabilities.sparseSerialWrites;
        if (capabilities.longNames) names = await readChannelLongNames(image);
      } catch (error) {
        log(`Channel long names could not be read (${error.message}). The radio image is available.`);
      }
    }
    log(`Read ${IMAGE_SIZE3.toLocaleString()} bytes in ${((performance.now() - began) / 1e3).toFixed(1)} s.`);
    $("progressBar").style.width = "100%";
    $("progressLabel").textContent = `100% \xB7 Read complete in ${formatDuration2((performance.now() - began) / 1e3)}`;
    validateImage(image);
    if (edited) {
      radioBackup = { image, names };
      status("Read complete. Your working image is still open. The connected radio backup is ready to save or use.");
    } else {
      useRadioImage({ image, names });
      status(`Read complete: ${modeName(image)} image. ${names ? "Channel long names loaded. " : ""}Save the original backup before editing.`);
    }
  } finally {
    if (entered) await exitProgramming();
  }
}
function useRadioImage({ image, names }) {
  baseline = image;
  edited = image.slice();
  originalBackup = image.slice();
  baselineLongNames = names;
  editedLongNames = new Map([...names ?? []].filter(([, name]) => name !== ""));
  backupSaved = false;
  radioBackup = null;
  selectedChannel = null;
  $("editPanel").hidden = true;
  $("riskAcknowledged").checked = false;
  renderChannels();
  renderSettings();
}
function useConnectedImage() {
  if (!radioBackup) return;
  if ((changedBlocks().length || pendingLongNames().length) && !window.confirm("Replace your working image and its staged edits with the backup just read from the connected radio?")) return;
  useRadioImage(radioBackup);
  status("The backup from the connected radio is now your working image.");
}
function saveConnectedBackup() {
  if (!radioBackup) return;
  saveFile(radioBackup.image, `TD-H9-${modeName(radioBackup.image)}-radio-backup.img`, "application/octet-stream");
  status("Connected radio backup download started.");
}
function saveBackup() {
  if (!originalBackup) return;
  saveFile(originalBackup, `TD-H9-${modeName(originalBackup)}-original-${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}.img`, "application/octet-stream");
  backupSaved = true;
  status("Original backup download started. Keep this file unchanged.");
  refresh();
}
function saveFile(bytes, name, type) {
  const blob = new Blob([bytes], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 3e4);
}
function downloadJson(archive = false) {
  if (!baseline || !edited) return;
  try {
    const document2 = exportPortable(baseline, edited, { archive, longNames: editedLongNames, baseLongNames: baselineLongNames });
    const bytes = JSON.stringify(document2, null, 2) + "\n";
    saveFile(bytes, `TD-H9-${modeName(edited)}-${archive ? "archive" : "config"}-${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}.json`, "application/json");
    status(archive ? "Lossless JSON archive downloaded with complete original image bytes." : "Readable configuration JSON downloaded. Load an .img backup or read the destination radio before importing it.");
  } catch (error) {
    status(error.message, true);
  }
}
function exportImg() {
  if (!edited) return;
  saveFile(edited, `TD-H9-${modeName(edited)}-working-${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}.img`, "application/octet-stream");
  status(editedLongNames.size ? "Working .img downloaded. Use CSV or JSON to save channel long names." : "Working .img downloaded. Keep the separate original backup unchanged.");
}
function downloadChannels() {
  if (!edited) return;
  try {
    const document2 = exportChannels(edited, editedLongNames);
    saveFile(serializeChannelsCsv(document2), `TD-H9-${modeName(edited)}-channels-${(/* @__PURE__ */ new Date()).toISOString().slice(0, 10)}.csv`, "text/csv;charset=utf-8");
    status(`${document2.channels.length} channel${document2.channels.length === 1 ? "" : "s"} exported as CSV. Radio settings and raw memory are not included.`);
  } catch (error) {
    status(error.message, true);
  }
}
function configuredShareApi() {
  return channelShareApi(document.querySelector('meta[name="h9-channel-share-api"]')?.content.trim(), location.href);
}
async function shareChannels() {
  if (!edited || busy || creatingChannelShare) return;
  const panel = $("shareChannelPanel");
  const link = $("shareChannelLink");
  const copy = $("copyChannelLink");
  const message = $("shareChannelStatus");
  panel.hidden = false;
  $("shareChannels").setAttribute("aria-expanded", "true");
  link.value = "";
  copy.disabled = true;
  message.textContent = "Creating a channel link\u2026";
  creatingChannelShare = true;
  refresh();
  try {
    const channels = exportChannels(edited, editedLongNames);
    if (!channels.channels.length) throw new Error("Add a channel before creating a share link.");
    const result = await createChannelShare(channels, location.href, configuredShareApi());
    link.value = result.url;
    copy.disabled = false;
    const count = channels.channels.length;
    const included = `${count} channel${count === 1 ? "" : "s"} included.`;
    if (result.short) message.textContent = `${included} Short link expires in 30 days.`;
    else if (result.url.length > 2e3) message.textContent = `${included} This link may be too long for some messaging apps. Use CSV if it gets cut off.`;
    else message.textContent = `${included} This link has no expiration.`;
    if (result.serviceUnavailable) message.textContent = `The short-link service is unavailable. A full link is ready. ${message.textContent}`;
  } catch (error) {
    message.textContent = error.message;
  } finally {
    creatingChannelShare = false;
    refresh();
  }
}
async function copyChannelLink() {
  const input = $("shareChannelLink");
  const message = $("shareChannelStatus");
  if (!input.value) return;
  try {
    await navigator.clipboard.writeText(input.value);
    message.textContent = "Channel link copied.";
  } catch {
    input.focus();
    input.select();
    message.textContent = "Copy the selected link.";
  }
}
function refreshIncomingShare() {
  const apply = $("applySharedChannels");
  apply.disabled = true;
  if (!sharedChannels) return;
  const count = sharedChannels.channels.length;
  const label = `${count} shared channel${count === 1 ? "" : "s"} \xB7 ${sharedChannels.mode} mode.`;
  let action;
  if (!edited) action = `Read your radio or open a ${sharedChannels.mode} backup to import these channels.`;
  else if (modeName(edited) !== sharedChannels.mode) action = `Open a ${sharedChannels.mode} image to import these channels.`;
  else {
    apply.disabled = busy;
    action = "Review the list, then import into your working image.";
  }
  const summary = $("incomingChannelShareSummary");
  const text = `${label} ${action}`;
  if (summary.textContent !== text) summary.textContent = text;
}
async function reviewChannelShare() {
  const page = location.href;
  const panel = $("incomingChannelShare");
  const summary = $("incomingChannelShareSummary");
  const preview = $("incomingChannelSharePreview");
  sharedChannels = null;
  panel.hidden = true;
  preview.replaceChildren();
  refreshIncomingShare();
  try {
    const link = parseChannelShareUrl(page);
    if (!link) return;
    $("incomingChannelShareTitle").textContent = link.preset === "gmrs" ? "U.S. GMRS channel preset" : "Open shared channels";
    panel.hidden = false;
    summary.textContent = "Opening shared channels\u2026";
    const channels = await openChannelShare(link, link.id ? configuredShareApi() : "");
    if (location.href !== page) return;
    const items = channels.channels.map((channel) => {
      const item = document.createElement("li");
      const name = channel.longName || channel.name || "Unnamed channel";
      item.textContent = `${channel.n} \xB7 ${name} \xB7 ${channel.rx} MHz${channel.tx ? "" : " \xB7 RX only"}`;
      return item;
    });
    preview.replaceChildren(...items);
    sharedChannels = channels;
    refreshIncomingShare();
  } catch (error) {
    if (location.href !== page) return;
    panel.hidden = false;
    summary.textContent = error.message;
  }
}
function dismissChannelShare() {
  sharedChannels = null;
  $("incomingChannelShare").hidden = true;
  $("incomingChannelSharePreview").replaceChildren();
  refreshIncomingShare();
  const url = new URL(location.href);
  url.searchParams.delete("share");
  if (url.searchParams.get("preset") === "gmrs") url.searchParams.delete("preset");
  url.hash = "";
  history.replaceState(history.state, "", url);
}
function stageChannelImport(result) {
  edited = result.image;
  editedLongNames = result.longNames;
  selectedChannel = null;
  $("editPanel").hidden = true;
  $("riskAcknowledged").checked = false;
  $("search").value = "";
  renderChannels();
}
async function applySharedChannels() {
  if (!edited || !sharedChannels) return;
  await work(async () => {
    const plan = inspectChannelImport(edited, sharedChannels, editedLongNames);
    if (plan.conflicts.length && !window.confirm(`Import will replace ${plan.conflicts.length} occupied channel${plan.conflicts.length === 1 ? "" : "s"} in the working image. Continue?`)) return;
    const result = importChannels(edited, sharedChannels, editedLongNames);
    dismissChannelShare();
    stageChannelImport(result);
    showStep(2);
    status(`Shared channels imported into the working image. ${result.additions.length} added, ${result.conflicts.length} replaced, ${result.unchanged.length} unchanged.`);
  });
}
async function openChannels(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  await work(async () => {
    if (!edited) throw new Error("Read the radio or open a backup before importing channels.");
    if (file.size > 2e6) throw new Error("Channels file is too large.");
    let document2;
    if (file.name.toLowerCase().endsWith(".json")) {
      try {
        document2 = JSON.parse(await file.text());
      } catch {
        throw new Error("Could not parse the older channels JSON file.");
      }
    } else document2 = parseChannelsCsv(await file.text(), edited);
    document2 = { ...document2, replaceAll: document2?.replaceAll === true || $("replaceChannels").checked };
    const plan = inspectChannelImport(edited, document2, editedLongNames);
    if ((plan.conflicts.length || plan.removals.length) && !window.confirm(`Import will replace ${plan.conflicts.length} occupied channel${plan.conflicts.length === 1 ? "" : "s"} and remove ${plan.removals.length} channel${plan.removals.length === 1 ? "" : "s"}${document2.replaceAll === true ? " because Replace all channels is selected" : ""}. Continue?`)) return;
    const result = importChannels(edited, document2, editedLongNames);
    $("replaceChannels").checked = false;
    stageChannelImport(result);
    status(`Imported ${document2.channels.length} channel entr${document2.channels.length === 1 ? "y" : "ies"}: ${result.additions.length} added, ${result.conflicts.length} replaced, ${result.removals.length} removed, ${result.unchanged.length} unchanged. Radio has not been changed.`);
  });
  event.target.value = "";
}
async function openJson(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  await work(async () => {
    if (file.size > 2e6) throw new Error("JSON file is too large for a TD-H9 image.");
    let document2;
    try {
      document2 = JSON.parse(await file.text());
    } catch {
      throw new Error("Could not parse the JSON file.");
    }
    const configuration = document2.formatVersion === 2;
    const parsed = importPortable(document2, configuration ? edited : null, editedLongNames);
    if (!configuration) {
      baseline = parsed.original;
      originalBackup = parsed.original.slice();
      baselineLongNames = parsed.baselineLongNames;
      backupSaved = true;
    }
    edited = parsed.edited;
    editedLongNames = parsed.longNames;
    $("riskAcknowledged").checked = false;
    renderChannels();
    renderSettings();
    status(`Opened ${file.name}: ${changedBlocks().length} changed block${changedBlocks().length === 1 ? "" : "s"}. Connect the same radio before writing.`);
  });
  event.target.value = "";
}
async function openBackup(event) {
  const file = event.target.files?.[0];
  if (!file) return;
  await work(async () => {
    const bytes = new Uint8Array(await file.arrayBuffer());
    validateImage(bytes);
    baseline = bytes;
    edited = bytes.slice();
    originalBackup = bytes.slice();
    baselineLongNames = null;
    editedLongNames = /* @__PURE__ */ new Map();
    backupSaved = true;
    $("riskAcknowledged").checked = false;
    renderChannels();
    renderSettings();
    status(`Opened ${file.name}: TD-H9 ${modeName(bytes)}. Connect the same radio before writing.`);
  });
  event.target.value = "";
}
function openFile(event) {
  const name = event.target.files?.[0]?.name.toLowerCase();
  if (!name) return;
  if (name.endsWith(".json")) return openJson(event);
  if (name.endsWith(".img")) return openBackup(event);
  status("Choose a TD-H9 .img backup or H9 Toolbox .json file.", true);
  event.target.value = "";
}
function toneLabel(tone) {
  if (tone.type === "off") return "\u2014";
  if (tone.type === "ctcss") return `${tone.value} Hz`;
  if (tone.type === "dcs") return `D${tone.value}${tone.polarity}`;
  return `Raw ${tone.value}`;
}
function toneSummary(ch) {
  const tx = toneLabel(ch.txTone), rx = toneLabel(ch.rxTone);
  if (tx === "\u2014" && rx === "\u2014") return "\u2014";
  return tx === rx ? tx : `TX ${tx} / RX ${rx}`;
}
function renderChannels() {
  const rows = $("channelRows");
  rows.replaceChildren();
  if (!edited) {
    rows.innerHTML = '<tr><td colspan="9" class="empty">Read from the radio or open a backup to see channels.</td></tr>';
    refresh();
    return;
  }
  const search = $("search").value.trim().toLowerCase();
  const showAll = $("showAll").checked;
  let count = 0;
  const fragment = document.createDocumentFragment();
  for (let n = 1; n <= CHANNEL_COUNT; n++) {
    const ch = readChannel(edited, n);
    if (ch.valid) count++;
    if (!ch.valid && !showAll) continue;
    const longName = ch.valid ? editedLongNames.get(n) ?? "" : "";
    if (search && !`${n} ${ch.name} ${longName} ${ch.rx || ""} ${ch.tx || ""} ${ch.mode} ${toneSummary(ch)}`.toLowerCase().includes(search)) continue;
    const row = document.createElement("tr");
    row.innerHTML = `<td>${n.toString().padStart(3, "0")}</td><td>${escapeHtml(longName || ch.name || "\u2014")}</td><td>${ch.rx || "\u2014"}</td><td>${ch.tx || "\u2014"}</td><td>${ch.valid ? ch.mode : "\u2014"}</td><td>${ch.valid ? escapeHtml(toneSummary(ch)) : "\u2014"}</td><td>${ch.valid ? ["Low", "Mid", "High", "?"][ch.power] : "\u2014"}</td><td>${ch.valid ? ch.scan ? "Yes" : "No" : "\u2014"}</td><td class="channel-actions"><button class="text-button" data-channel="${n}" aria-label="${ch.valid ? "Edit" : "Add"} channel ${n}">${ch.valid ? "Edit" : "Add"}</button>${ch.valid ? `<button class="text-button danger-text" data-remove="${n}" aria-label="Remove channel ${n}">Remove</button>` : ""}</td>`;
    fragment.append(row);
  }
  rows.append(fragment);
  if (!rows.children.length) rows.innerHTML = '<tr><td colspan="9" class="empty">No channels match.</td></tr>';
  $("channelCount").textContent = `${count} populated`;
  refresh();
}
function setToneForm(side, tone) {
  const prefix = `edit${side}`;
  const raw = $(`${prefix}ToneType`).querySelector('[value="raw"]');
  raw.hidden = tone.type !== "raw";
  raw.disabled = tone.type !== "raw";
  raw.textContent = tone.type === "raw" ? `Unknown (${tone.value}) \xB7 preserve` : "Unknown \xB7 preserve";
  $(`${prefix}ToneType`).value = tone.type;
  selectPreservingUnknown($(`${prefix}Ctcss`), tone.type === "ctcss" ? tone.value : "88.5");
  selectPreservingUnknown($(`${prefix}Dcs`), tone.type === "dcs" ? tone.value : "023");
  $(`${prefix}Polarity`).value = tone.polarity || "N";
  updateToneControls(side);
}
function selectPreservingUnknown(select, value) {
  select.querySelector("[data-unknown]")?.remove();
  if (![...select.options].some((option) => option.value === value)) {
    const option = new Option(`${value} \xB7 current value`, value);
    option.dataset.unknown = "true";
    select.add(option);
  }
  select.value = value;
}
function updateToneControls(side) {
  const prefix = `edit${side}`;
  const type = $(`${prefix}ToneType`).value;
  $(`${prefix}CtcssWrap`).hidden = type !== "ctcss";
  $(`${prefix}DcsWrap`).hidden = type !== "dcs";
  $(`${prefix}PolarityWrap`).hidden = type !== "dcs";
}
function toneForm(side, original) {
  const prefix = `edit${side}`, type = $(`${prefix}ToneType`).value;
  if (type === "raw") return original;
  return { type, value: type === "ctcss" ? $(`${prefix}Ctcss`).value : type === "dcs" ? $(`${prefix}Dcs`).value : "", polarity: $(`${prefix}Polarity`).value };
}
function startEdit(n) {
  const ch = readChannel(edited, n);
  selectedChannel = n;
  const rx = parseMHz(ch.rx ?? ""), tx = parseMHz(ch.tx ?? "");
  const actualShift = rx !== null && tx !== null ? Number((tx - rx).toFixed(5)) : null;
  const band = rx !== null ? standardOffset(rx) : null;
  const standardShift = band && (ch.offsetDirection === 1 || ch.offsetDirection === 2) ? ch.offsetDirection === 1 ? -band.offset : band.offset : null;
  customShift = actualShift !== null && actualShift !== 0 && (ch.offsetDirection === 0 || standardShift === null || Math.abs(actualShift - standardShift) > 1e-5) ? actualShift : null;
  directionAuto = !ch.valid || ch.offsetDirection === 0 && customShift === null;
  txManuallyEdited = ch.valid && !ch.tx;
  $("editHeading").textContent = `${ch.valid ? "Edit" : "Add"} channel ${n}`;
  $("editName").value = ch.valid ? ch.name : "";
  $("editLongName").value = ch.valid ? editedLongNames.get(n) ?? "" : "";
  $("editRx").value = ch.valid ? ch.rx : "";
  $("editTx").value = ch.valid ? ch.tx || "" : "";
  $("editDirection").value = String(ch.valid ? ch.offsetDirection : 0);
  $("editMode").value = ch.valid ? ch.mode : "FM";
  $("editPower").value = String(ch.valid ? ch.power : 2);
  $("editPttId").value = String(ch.valid ? ch.pttId : 0);
  $("editScramble").querySelector("[data-unknown]")?.remove();
  if (ch.valid && ch.scramble > 16) {
    const option = new Option(`Unknown (${ch.scramble}) \xB7 preserve`, String(ch.scramble));
    option.dataset.unknown = "true";
    $("editScramble").add(option);
  }
  $("editScramble").value = String(ch.valid ? ch.scramble : 0);
  $("editUsed").checked = ch.valid ? ch.used : true;
  $("editScan").checked = ch.valid ? ch.scan : true;
  $("editBusyLock").checked = ch.valid && ch.busyLock;
  $("editHopping").checked = ch.valid && ch.hopping;
  setToneForm("Tx", ch.valid ? ch.txTone : { type: "off", value: "", polarity: "N" });
  setToneForm("Rx", ch.valid ? ch.rxTone : { type: "off", value: "", polarity: "N" });
  $("clearEdit").hidden = !ch.valid;
  $("editError").textContent = "";
  $("txHint").textContent = txManuallyEdited ? "Receive-only channel: TX stays blank until you choose a suggested TX." : customShift !== null ? `Existing custom split (${customShift >= 0 ? "+" : ""}${customShift.toFixed(5)} MHz) will follow RX changes.` : "Changing RX updates TX. Repeater suggestions use US band-plan defaults; verify the repeater listing.";
  $("editPanel").hidden = false;
  $("editPanel").scrollIntoView({ block: "nearest", behavior: "smooth" });
}
function updateSuggestedTx() {
  if (!selectedChannel) return;
  if (txManuallyEdited) {
    $("txHint").textContent = "Manual TX is preserved. Choose \u201CUse suggested TX\u201D to resume automatic updates.";
    return;
  }
  const plan = planTransmit($("editRx").value, { direction: Number($("editDirection").value), autoDirection: directionAuto, customShift });
  if (!plan) {
    $("txHint").textContent = "Enter a valid RX frequency to calculate TX.";
    return;
  }
  $("editDirection").value = String(plan.direction);
  $("editTx").value = plan.tx ?? "";
  $("txHint").textContent = plan.message;
}
function createChannel() {
  if (!edited) return;
  const entry = $("newChannelNumber").value.trim();
  const n = entry ? Number(entry) : Array.from({ length: CHANNEL_COUNT }, (_, i) => i + 1).find((number) => !readChannel(edited, number).valid);
  if (!Number.isInteger(n) || n < 1 || n > CHANNEL_COUNT) {
    status("Choose a channel number from 1 to 199.", true);
    return;
  }
  if (readChannel(edited, n).valid) {
    status(`Channel ${n} is occupied. Choose an empty channel.`, true);
    return;
  }
  $("search").value = "";
  $("newChannelNumber").value = "";
  startEdit(n);
}
function applyEdit() {
  if (!edited || !selectedChannel) return;
  try {
    if (parseMHz($("editRx").value) === null) throw new Error("Enter a valid RX frequency in MHz.");
    if (["1", "2"].includes($("editDirection").value) && !$("editTx").value.trim()) throw new Error("This repeater needs a TX frequency. Check the direction or enter TX manually.");
    const original = readChannel(edited, selectedChannel);
    const form = {
      name: $("editName").value,
      rx: $("editRx").value.trim(),
      tx: $("editTx").value.trim(),
      offsetDirection: $("editDirection").value,
      mode: $("editMode").value,
      power: $("editPower").value,
      pttId: $("editPttId").value,
      scramble: $("editScramble").value,
      used: $("editUsed").checked,
      scan: $("editScan").checked,
      busyLock: $("editBusyLock").checked,
      hopping: $("editHopping").checked,
      txTone: toneForm("Tx", original.txTone),
      rxTone: toneForm("Rx", original.rxTone)
    };
    const longName = checkLongName($("editLongName").value);
    edited = writeChannel(edited, selectedChannel, form);
    if (longName !== (editedLongNames.get(selectedChannel) ?? "")) {
      editedLongNames.set(selectedChannel, longName);
    }
    $("riskAcknowledged").checked = false;
    $("editPanel").hidden = true;
    status(`Channel ${selectedChannel} changes staged.`);
    selectedChannel = null;
    renderChannels();
  } catch (error) {
    $("editError").textContent = error.message;
  }
}
function removeChannel(n) {
  if (!edited || !readChannel(edited, n).valid) return;
  const name = readChannel(edited, n).name;
  if (!window.confirm(`Remove channel ${n}${name ? ` (${name})` : ""} from the working image? The radio is not changed until you write.`)) return;
  edited = clearChannel(edited, n);
  editedLongNames.set(n, "");
  $("riskAcknowledged").checked = false;
  status(`Channel ${n} removed from the image. Radio has not been changed.`);
  selectedChannel = null;
  $("editPanel").hidden = true;
  renderChannels();
}
function renderSettings() {
  const root = $("settingsGroups");
  const open = new Set([...root.querySelectorAll("details[open]")].map((node) => node.dataset.group));
  root.replaceChildren();
  if (!edited) {
    root.textContent = "Read from the radio or open a backup to inspect its settings.";
    return;
  }
  for (const group of SETTING_GROUPS) {
    const details = document.createElement("details");
    details.className = "setting-group";
    details.dataset.group = group;
    details.open = open.has(group) || !open.size && (group === "Radio" || group === "APRS identity");
    const summary = document.createElement("summary");
    summary.textContent = `${group} \xB7 ${SETTINGS.filter((s) => s.section === group).length}`;
    details.append(summary);
    const grid = document.createElement("div");
    grid.className = "settings-grid";
    for (const setting of SETTINGS.filter((s) => s.section === group)) {
      const value = readSetting(edited, setting);
      const field = document.createElement("div");
      field.className = "setting-field";
      const title = document.createElement("div");
      title.className = "option-help setting-title";
      const label = document.createElement("label");
      label.textContent = setting.label;
      label.htmlFor = `setting-${setting.id}`;
      const helpId = `setting-help-${setting.id}`;
      const info = document.createElement("button");
      info.className = "info-button";
      info.type = "button";
      info.setAttribute("aria-label", `About ${setting.label}`);
      info.setAttribute("aria-describedby", helpId);
      info.setAttribute("aria-expanded", "false");
      const tip = document.createElement("span");
      tip.className = "tooltip-text";
      tip.id = helpId;
      tip.setAttribute("role", "tooltip");
      tip.textContent = SETTING_HELP[setting.id];
      title.append(label, info, tip);
      let control;
      if (setting.type === "select") {
        control = document.createElement("select");
        for (const [n, caption, requirement] of setting.options) {
          control.add(new Option(requirement ? `${caption} (${requirement})` : caption, String(n)));
        }
        if (![...control.options].some((o) => o.value === value)) control.add(new Option(`Unknown (${value}) \xB7 preserve`, value));
      } else {
        control = document.createElement("input");
        control.type = setting.type === "text" ? setting.sensitive ? "password" : "text" : "number";
        if (setting.type === "text") control.maxLength = setting.length;
        else {
          control.min = setting.min;
          control.max = setting.max;
          control.step = 1;
        }
        control.autocomplete = "off";
        control.spellcheck = false;
      }
      control.id = `setting-${setting.id}`;
      control.setAttribute("aria-describedby", helpId);
      control.value = value;
      if (value === "Uninitialized") {
        control.disabled = true;
      }
      control.dataset.setting = setting.id;
      control.dataset.original = value;
      field.append(title, control);
      grid.append(field);
    }
    details.append(grid);
    if (group === "GNSS") {
      const fixed = document.createElement("p");
      fixed.className = "fine setting-note";
      fixed.textContent = `Fixed position: ${readFixedPosition(edited)}. This value is shown for inspection and is not editable here.`;
      details.append(fixed);
    }
    root.append(details);
  }
  $("settingsCount").textContent = `${SETTINGS.length} mapped`;
}
function applySettings() {
  if (!edited) return;
  const controls = [...$("settingsGroups").querySelectorAll("[data-setting]")];
  const changed = controls.filter((c) => c.value !== c.dataset.original);
  if (!changed.length) {
    status("Settings unchanged.");
    return;
  }
  try {
    let next = edited;
    for (const control of changed) {
      const setting = SETTINGS.find((s) => s.id === control.dataset.setting);
      next = writeSetting(next, setting, control.value);
    }
    edited = next;
    $("riskAcknowledged").checked = false;
    $("settingsError").textContent = "";
    renderSettings();
    refresh();
    status(`${changed.length} setting${changed.length === 1 ? "" : "s"} updated in the image. Radio has not been changed.`);
  } catch (error) {
    $("settingsError").textContent = error.message;
  }
}
function changedBlocks() {
  if (!baseline || !edited) return [];
  const changed = [];
  for (let address = 0; address < MEM_SIZE; address += BLOCK3) {
    if (!same(baseline.slice(address + 8, address + 8 + BLOCK3), edited.slice(address + 8, address + 8 + BLOCK3))) changed.push(address);
  }
  return changed;
}
function pendingLongNames() {
  return baseline && edited ? longNameChanges(baselineLongNames, editedLongNames, baseline, edited) : [];
}
async function writeChanges() {
  await work(async () => {
    if (!$("riskAcknowledged").checked || !baseline || !edited) throw new Error("Review your channels and settings and confirm you are ready to write first.");
    const addresses = changedBlocks();
    const names = pendingLongNames();
    if (!addresses.length && !names.length) return;
    if (addresses.some((a) => !(a < 8064 || a >= 12288 && a < 12608))) throw new Error("An edit touches an unsupported radio memory region.");
    let entered = false;
    let writes = 0;
    try {
      status("Checking radio before writing changes\u2026");
      let ident = await enterProgramming();
      entered = true;
      if (!same(ident, baseline.slice(0, 8))) throw new Error(`Radio mode differs from backup (${modeNames2[ident[7]]} vs ${modeName(baseline)}). No data written.`);
      const verifiedNames = [];
      if (usbSession || names.length) {
        const capability = await probeCloneCapabilities();
        if (usbSession && !capability.sparseSerialWrites) {
          sparseSerialWrites = false;
          throw new Error("This firmware supports USB-C reads only. Connect over Bluetooth to write changes.");
        }
        if (!capability.longNames && names.some((change) => !change.implicit)) {
          throw new Error("Upgrade to H9 Toolbox Firmware with channel long-name support before writing these changes.");
        }
        if (capability.resync) {
          await exitProgramming();
          entered = false;
          await new Promise((resolve) => setTimeout(resolve, 300));
          ident = await enterProgramming();
          entered = true;
          if (!same(ident, baseline.slice(0, 8))) throw new Error("Radio mode differs from backup. No data written.");
        }
        if (capability.longNames) {
          for (const change of names) {
            const current = await readLongName(labelRadio, change.channel);
            if (!change.implicit && current !== change.previous && current !== change.next) {
              throw new Error(`Channel ${change.channel} long name changed since the backup. Read the radio again before writing. No data written.`);
            }
            verifiedNames.push({ ...change, current });
          }
          baselineLongNames ??= /* @__PURE__ */ new Map();
          for (const change of verifiedNames) {
            baselineLongNames.set(change.channel, change.current);
            if (change.implicit) editedLongNames.set(change.channel, "");
          }
        }
      }
      const nameWrites = verifiedNames.filter((change) => change.current !== change.next);
      const total = addresses.length + nameWrites.length;
      for (const address of addresses) {
        const original = baseline.slice(address + 8, address + 8 + BLOCK3);
        const current = await readBlock(address);
        if (!same(current, original)) throw new Error(`Radio memory changed at 0x${address.toString(16)} since the backup. No data written.`);
      }
      if (total) startProgress("Writing verified changes");
      for (const address of addresses) {
        const next = edited.slice(address + 8, address + 8 + BLOCK3);
        await writeBlock(address, next);
        const verify = await readBlock(address);
        if (!same(verify, next)) throw new Error(`Readback differs at 0x${address.toString(16)}. Stopped after ${writes} verified writes.`);
        baseline.set(next, address + 8);
        showProgress(++writes, total);
      }
      for (const change of nameWrites) {
        await writeLongName(labelRadio, change.channel, change.next);
        baselineLongNames.set(change.channel, change.next);
        showProgress(++writes, total);
      }
      $("riskAcknowledged").checked = false;
      status(total ? `${addresses.length} image block${addresses.length === 1 ? "" : "s"} and ${nameWrites.length} long name${nameWrites.length === 1 ? "" : "s"} written and read back.` : "The radio already matches these changes.");
      renderChannels();
      renderSettings();
    } finally {
      if (entered) await exitProgramming();
    }
  });
}
$("previousStep").addEventListener("click", () => showStep(currentStep - 1));
$("nextStep").addEventListener("click", () => showStep(currentStep + 1));
$("reconnectStep").addEventListener("click", () => showStep(0));
$("connect").addEventListener("click", () => startConnection(connectBluetooth2));
$("connectUsb").addEventListener("click", () => startConnection(connectSerial));
$("disconnect").addEventListener("click", () => work(async () => {
  await closeConnection();
  status("Radio disconnected.");
}));
$("read").addEventListener("click", () => work(readRadio));
$("save").addEventListener("click", saveBackup);
$("saveConnectedBackup").addEventListener("click", saveConnectedBackup);
$("useConnectedImage").addEventListener("click", useConnectedImage);
$("exportJson").addEventListener("click", () => downloadJson(false));
$("exportArchive").addEventListener("click", () => downloadJson(true));
$("exportImg").addEventListener("click", exportImg);
$("exportChannels").addEventListener("click", downloadChannels);
$("shareChannels").addEventListener("click", shareChannels);
$("copyChannelLink").addEventListener("click", copyChannelLink);
$("applySharedChannels").addEventListener("click", applySharedChannels);
$("dismissSharedChannels").addEventListener("click", dismissChannelShare);
window.addEventListener("hashchange", reviewChannelShare);
$("openFile").addEventListener("change", openFile);
$("openChannels").addEventListener("change", openChannels);
function closeInfoTips() {
  for (const button of document.querySelectorAll('.info-button[aria-expanded="true"]')) button.setAttribute("aria-expanded", "false");
}
document.addEventListener("click", (event) => {
  const button = event.target.closest(".info-button");
  if (!button) {
    closeInfoTips();
    return;
  }
  const wasOpen = button.getAttribute("aria-expanded") === "true";
  closeInfoTips();
  button.setAttribute("aria-expanded", String(!wasOpen));
});
document.addEventListener("keydown", (event) => {
  if (event.key === "Escape") {
    closeInfoTips();
    if (document.activeElement?.matches?.(".info-button")) document.activeElement.blur();
  }
});
$("search").addEventListener("input", renderChannels);
$("showAll").addEventListener("change", renderChannels);
$("channelRows").addEventListener("click", (event) => {
  const remove = event.target.closest("[data-remove]")?.dataset.remove;
  if (remove) {
    removeChannel(Number(remove));
    return;
  }
  const n = event.target.closest("[data-channel]")?.dataset.channel;
  if (n) startEdit(Number(n));
});
$("createChannel").addEventListener("click", createChannel);
$("newChannelNumber").addEventListener("keydown", (event) => {
  if (event.key === "Enter") createChannel();
});
$("editRx").addEventListener("input", updateSuggestedTx);
$("editTx").addEventListener("input", () => {
  txManuallyEdited = true;
  $("txHint").textContent = $("editTx").value.trim() ? "Manual TX is preserved when RX changes." : "Receive-only: TX stays blank when RX changes.";
});
$("editDirection").addEventListener("change", () => {
  directionAuto = false;
  txManuallyEdited = false;
  customShift = null;
  updateSuggestedTx();
});
$("suggestTx").addEventListener("click", () => {
  directionAuto = true;
  txManuallyEdited = false;
  customShift = null;
  updateSuggestedTx();
});
$("cancelEdit").addEventListener("click", () => {
  selectedChannel = null;
  $("editPanel").hidden = true;
});
$("applyEdit").addEventListener("click", applyEdit);
$("clearEdit").addEventListener("click", () => {
  if (selectedChannel) removeChannel(selectedChannel);
});
$("applySettings").addEventListener("click", applySettings);
for (const side of ["Tx", "Rx"]) {
  const prefix = `edit${side}`;
  $(`${prefix}Ctcss`).replaceChildren(...CTCSS_TONES.map((value) => new Option(value.toFixed(1), value.toFixed(1))));
  $(`${prefix}Dcs`).replaceChildren(...DCS_CODES.map((value) => new Option(value, value)));
  $(`${prefix}ToneType`).addEventListener("change", () => updateToneControls(side));
}
$("editScramble").replaceChildren(new Option("Off", "0"), ...Array.from({ length: 16 }, (_, i) => new Option(`Code ${i + 1}`, String(i + 1))));
$("riskAcknowledged").addEventListener("change", refresh);
$("write").addEventListener("click", writeChanges);
refresh();
reviewChannelShare();
logoTool = mountLogoTool($("logoTool"), {
  onStatus: (message, error) => status(message, error),
  connection: {
    session: () => toolbox && resourceRadio && connectedName() ? { radio: resourceRadio, name: connectedName() } : null,
    onBusy: (flag2) => {
      logoBusy = flag2;
      busy = flag2;
      refresh();
    },
    blocked: () => busy && !logoBusy
  }
});
refresh();
