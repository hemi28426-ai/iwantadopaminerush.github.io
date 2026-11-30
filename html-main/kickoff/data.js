'use strict';
// ================= Kickoff Unblocked — shared data + helpers =================
const TAU = Math.PI * 2;
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a = 0, b = 1) => a + Math.random() * (b - a);
const sgn = v => (v < 0 ? -1 : 1);
const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) * 1.15;
function angDiff(a, b) { let d = (b - a) % TAU; if (d > Math.PI) d -= TAU; else if (d < -Math.PI) d += TAU; return d; }
function rng(seed) { return function () { seed |= 0; seed = (seed + 0x6D2B79F5) | 0; let t = Math.imul(seed ^ (seed >>> 15), 1 | seed); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
// distance from point to segment a-b, plus the 0..1 position along it
function segDist(px, pz, ax, az, bx, bz) {
  const dx = bx - ax, dz = bz - az, l2 = dx * dx + dz * dz || 1e-9;
  const t = clamp(((px - ax) * dx + (pz - az) * dz) / l2, 0, 1);
  return [Math.hypot(px - (ax + dx * t), pz - (az + dz * t)), t];
}
const hexCss = h => '#' + h.toString(16).padStart(6, '0');
function lum(h) { return (0.2126 * (h >> 16 & 255) + 0.7152 * (h >> 8 & 255) + 0.0722 * (h & 255)) / 255; }
function colDist(a, b) { const r = (a >> 16 & 255) - (b >> 16 & 255), g = (a >> 8 & 255) - (b >> 8 & 255), c = (a & 255) - (b & 255); return Math.sqrt(r * r * 0.3 + g * g * 0.59 + c * c * 0.11); }
// the colour as a red-green colour-blind (deuteranope) player sees it: kit clashes check this too
function cbRGB(h) { const r = h >> 16 & 255, g = h >> 8 & 255, b = h & 255; return [0.367 * r + 0.861 * g - 0.228 * b, 0.28 * r + 0.673 * g + 0.047 * b, -0.012 * r + 0.043 * g + 0.969 * b]; }
function cbDist(a, b) { const A = cbRGB(a), B = cbRGB(b), r = A[0] - B[0], g = A[1] - B[1], c = A[2] - B[2]; return Math.sqrt(r * r * 0.3 + g * g * 0.59 + c * c * 0.11); }

// pitch sizes per team size (metres)
const MODES = {
  11: { n: 11, L: 100, W: 64, GW: 7.32, GH: 2.44, PAd: 16.5, PAw: 40.3, GAd: 5.5, GAw: 18.3, spot: 11, circle: 9.15, net: 2.0, cam: 1 },
  7: { n: 7, L: 70, W: 46, GW: 6.0, GH: 2.2, PAd: 13, PAw: 30, GAd: 4.5, GAw: 13, spot: 9.5, circle: 7, net: 1.7, cam: 0.8 },
  5: { n: 5, L: 48, W: 30, GW: 4.6, GH: 2.0, PAd: 9, PAw: 20, GAd: 3.5, GAw: 9, spot: 7.5, circle: 5, net: 1.4, cam: 0.62 },
};

// formation slots: [x: 0 own goal line .. 1 other goal line, z: -1 left .. 1 right (facing the attack), role]
const FORMATIONS = {
  '4-3-3': [[0.02, 0, 'GK'], [0.24, -0.8, 'DEF'], [0.2, -0.3, 'DEF'], [0.2, 0.3, 'DEF'], [0.24, 0.8, 'DEF'], [0.45, -0.52, 'MID'], [0.38, 0, 'MID'], [0.45, 0.52, 'MID'], [0.68, -0.74, 'FWD'], [0.75, 0, 'FWD'], [0.68, 0.74, 'FWD']],
  '4-4-2': [[0.02, 0, 'GK'], [0.24, -0.8, 'DEF'], [0.2, -0.3, 'DEF'], [0.2, 0.3, 'DEF'], [0.24, 0.8, 'DEF'], [0.47, -0.8, 'MID'], [0.42, -0.26, 'MID'], [0.42, 0.26, 'MID'], [0.47, 0.8, 'MID'], [0.72, -0.24, 'FWD'], [0.72, 0.24, 'FWD']],
  '4-2-3-1': [[0.02, 0, 'GK'], [0.24, -0.8, 'DEF'], [0.2, -0.3, 'DEF'], [0.2, 0.3, 'DEF'], [0.24, 0.8, 'DEF'], [0.37, -0.28, 'MID'], [0.37, 0.28, 'MID'], [0.57, -0.72, 'MID'], [0.56, 0, 'MID'], [0.57, 0.72, 'MID'], [0.76, 0, 'FWD']],
  '4-1-4-1': [[0.02, 0, 'GK'], [0.24, -0.8, 'DEF'], [0.2, -0.3, 'DEF'], [0.2, 0.3, 'DEF'], [0.24, 0.8, 'DEF'], [0.35, 0, 'MID'], [0.5, -0.78, 'MID'], [0.48, -0.27, 'MID'], [0.48, 0.27, 'MID'], [0.5, 0.78, 'MID'], [0.75, 0, 'FWD']],
  '4-1-2-1-2': [[0.02, 0, 'GK'], [0.24, -0.8, 'DEF'], [0.2, -0.3, 'DEF'], [0.2, 0.3, 'DEF'], [0.24, 0.8, 'DEF'], [0.35, 0, 'MID'], [0.45, -0.46, 'MID'], [0.45, 0.46, 'MID'], [0.57, 0, 'MID'], [0.74, -0.22, 'FWD'], [0.74, 0.22, 'FWD']],
  '3-5-2': [[0.02, 0, 'GK'], [0.21, -0.55, 'DEF'], [0.19, 0, 'DEF'], [0.21, 0.55, 'DEF'], [0.43, -0.88, 'MID'], [0.36, 0, 'MID'], [0.47, -0.34, 'MID'], [0.47, 0.34, 'MID'], [0.43, 0.88, 'MID'], [0.73, -0.22, 'FWD'], [0.73, 0.22, 'FWD']],
  '3-4-3': [[0.02, 0, 'GK'], [0.21, -0.55, 'DEF'], [0.19, 0, 'DEF'], [0.21, 0.55, 'DEF'], [0.45, -0.86, 'MID'], [0.4, -0.25, 'MID'], [0.4, 0.25, 'MID'], [0.45, 0.86, 'MID'], [0.7, -0.62, 'FWD'], [0.76, 0, 'FWD'], [0.7, 0.62, 'FWD']],
  '5-3-2': [[0.02, 0, 'GK'], [0.27, -0.88, 'DEF'], [0.2, -0.42, 'DEF'], [0.18, 0, 'DEF'], [0.2, 0.42, 'DEF'], [0.27, 0.88, 'DEF'], [0.43, -0.46, 'MID'], [0.38, 0, 'MID'], [0.43, 0.46, 'MID'], [0.7, -0.22, 'FWD'], [0.7, 0.22, 'FWD']],
  '7': [[0.02, 0, 'GK'], [0.22, -0.45, 'DEF'], [0.22, 0.45, 'DEF'], [0.46, -0.72, 'MID'], [0.42, 0, 'MID'], [0.46, 0.72, 'MID'], [0.72, 0, 'FWD']],
  '5': [[0.02, 0, 'GK'], [0.24, 0, 'DEF'], [0.47, -0.62, 'MID'], [0.47, 0.62, 'MID'], [0.72, 0, 'FWD']],
};
const NUMBERS = {
  '4-3-3': [1, 3, 4, 5, 2, 8, 6, 10, 11, 9, 7], '4-4-2': [1, 3, 4, 5, 2, 11, 8, 6, 7, 9, 10], '4-2-3-1': [1, 3, 4, 5, 2, 6, 8, 11, 10, 7, 9],
  '4-1-4-1': [1, 3, 4, 5, 2, 6, 11, 8, 10, 7, 9], '4-1-2-1-2': [1, 3, 4, 5, 2, 6, 8, 7, 10, 11, 9], '3-5-2': [1, 5, 4, 15, 3, 6, 8, 10, 2, 11, 9],
  '3-4-3': [1, 5, 4, 15, 3, 6, 8, 2, 11, 9, 7], '5-3-2': [1, 3, 5, 4, 15, 2, 8, 6, 10, 11, 9], '7': [1, 2, 4, 11, 6, 7, 9], '5': [1, 4, 11, 7, 9],
};

// 16 original clubs. kit = [shirt, shorts, socks]; third = the change kit when home and away both clash; gk = keeper's first choice [shirt, shorts]
// Playing style comes from: form, r (team ratings), tactic (AI line: 0 sits deep, 1 balanced, 2 presses high), star (the line with the standout player), flair (dribbling)
// names = [main region, second region] the squad's surnames come from
const TEAMS = [
  { name: 'Redwood Rovers', short: 'RDR', home: [0xd8282b, 0xffffff, 0xd8282b], away: [0xf2f2f2, 0x1b1b1b, 0xf2f2f2], third: [0x1c2541, 0xd8282b, 0x1c2541], gk: [0x2ecc71, 0x111111], form: '4-3-3', r: { pace: 84, shot: 81, pass: 79, def: 76, gk: 78 }, tactic: 1, style: 'Wing play', star: 'FWD', flair: 2, names: ['EN', 'WA'] },
  { name: 'Bluehaven City', short: 'BHC', home: [0x5aa9e6, 0x0e2a47, 0x5aa9e6], away: [0x0e2a47, 0x5aa9e6, 0x0e2a47], third: [0xff9f1c, 0x0e2a47, 0xff9f1c], gk: [0xf2c12e, 0x222222], form: '4-3-3', r: { pace: 79, shot: 81, pass: 87, def: 80, gk: 82 }, tactic: 1, style: 'Possession', star: 'MID', flair: 1, names: ['EN', 'FR'] },
  { name: 'Emerald Athletic', short: 'EMA', home: [0x15884a, 0xffffff, 0x15884a], away: [0xffffff, 0x15884a, 0xffffff], third: [0x2b2b2b, 0x2b2b2b, 0x15884a], gk: [0xf39c12, 0x111111], form: '4-4-2', r: { pace: 75, shot: 76, pass: 79, def: 83, gk: 79 }, tactic: 0, style: 'Compact', star: 'DEF', flair: 0, names: ['IE', 'NL'] },
  { name: 'Goldport United', short: 'GPU', home: [0xf3c623, 0x111111, 0x111111], away: [0x111111, 0xf3c623, 0x111111], third: [0xffffff, 0x111111, 0xf3c623], gk: [0x16a3d9, 0x111111], form: '4-2-3-1', r: { pace: 87, shot: 81, pass: 74, def: 75, gk: 74 }, tactic: 0, style: 'Counter-attack', star: 'FWD', flair: 1, names: ['WA', 'EN'] },
  { name: 'Violet Valley', short: 'VIO', home: [0x6c3fb5, 0xffffff, 0x6c3fb5], away: [0xeeeeee, 0x6c3fb5, 0x6c3fb5], third: [0xf7d046, 0x4a2a85, 0xf7d046], gk: [0x27ae60, 0x111111], form: '4-4-2', r: { pace: 77, shot: 79, pass: 81, def: 77, gk: 79 }, tactic: 1, style: 'Crossing', star: 'MID', flair: 0, names: ['FR', 'WA'] },
  { name: 'Ironbridge Town', short: 'IRT', home: [0x202020, 0x202020, 0xffffff], away: [0xffffff, 0x202020, 0x202020], third: [0xc0392b, 0x202020, 0xc0392b], gk: [0xf39c12, 0x111111], form: '5-3-2', r: { pace: 71, shot: 74, pass: 73, def: 87, gk: 85 }, tactic: 0, style: 'Low block', star: 'DEF', flair: -2, names: ['EN', 'SL'] },
  { name: 'Coral Bay', short: 'CBY', home: [0xff7f50, 0x0f6f73, 0xff7f50], away: [0x0f6f73, 0xff7f50, 0x0f6f73], third: [0xffffff, 0x0f6f73, 0xff7f50], gk: [0xb8e986, 0x1b1b1b], form: '4-3-3', r: { pace: 88, shot: 77, pass: 76, def: 73, gk: 73 }, tactic: 2, style: 'High press', star: 'FWD', flair: 2, names: ['PT', 'LA'] },
  { name: 'Northstar FC', short: 'NSF', home: [0xffffff, 0x14213d, 0xffffff], away: [0x14213d, 0xffffff, 0x14213d], third: [0xb0172f, 0xffffff, 0xb0172f], gk: [0xc0392b, 0x111111], form: '4-2-3-1', r: { pace: 79, shot: 87, pass: 82, def: 76, gk: 77 }, tactic: 1, style: 'Clinical', star: 'FWD', flair: 1, names: ['NO', 'DE'] },
  { name: 'Kingsmere Wanderers', short: 'KMW', home: [0x1d4ed8, 0xffffff, 0x1d4ed8], away: [0xf4b400, 0x0b1f4d, 0xf4b400], third: [0xffffff, 0x1d4ed8, 0xffffff], gk: [0x2ecc71, 0x111111], form: '4-1-2-1-2', r: { pace: 80, shot: 83, pass: 77, def: 76, gk: 77 }, tactic: 1, style: 'Direct', star: 'FWD', flair: 0, names: ['EN', 'EA'] },
  { name: 'Saltmarsh Albion', short: 'SMA', home: [0x7a1c3c, 0xffffff, 0x7a1c3c], away: [0xf0e6cc, 0x7a1c3c, 0xf0e6cc], third: [0x5fb3e8, 0x7a1c3c, 0x5fb3e8], gk: [0x16a3d9, 0x111111], form: '4-1-4-1', r: { pace: 74, shot: 73, pass: 76, def: 84, gk: 80 }, tactic: 0, style: 'Grit', star: 'DEF', flair: -1, names: ['IE', 'NO'] },
  { name: 'Tidewater FC', short: 'TDW', home: [0x0e9a94, 0x0b2239, 0x0e9a94], away: [0xffffff, 0x0e9a94, 0xffffff], third: [0xff6b35, 0x0b2239, 0xff6b35], gk: [0x111111, 0x111111], form: '3-4-3', r: { pace: 83, shot: 84, pass: 80, def: 70, gk: 72 }, tactic: 2, style: 'All-out attack', star: 'FWD', flair: 1, names: ['NL', 'WA'] },
  { name: 'Rosecastle', short: 'RSC', home: [0xe0457b, 0x1b1b1b, 0xe0457b], away: [0x1b1b1b, 0xe0457b, 0x1b1b1b], third: [0xffffff, 0xe0457b, 0xffffff], gk: [0xa3e635, 0x111111], form: '4-3-3', r: { pace: 77, shot: 81, pass: 88, def: 74, gk: 77 }, tactic: 1, style: 'Short passing', star: 'MID', flair: 3, names: ['IT', 'FR'] },
  { name: 'Ashgrove Dynamo', short: 'ASD', home: [0x56606e, 0x1f242b, 0xb7e03a], away: [0xb7e03a, 0x56606e, 0xb7e03a], third: [0x1f242b, 0xb7e03a, 0x1f242b], gk: [0xff7043, 0x111111], form: '3-5-2', r: { pace: 75, shot: 77, pass: 84, def: 79, gk: 79 }, tactic: 1, style: 'Midfield control', star: 'MID', flair: 0, names: ['SL', 'TR'] },
  { name: 'Sporting Solano', short: 'SPS', home: [0xf26a1b, 0x10213f, 0xf26a1b], away: [0x10213f, 0xf26a1b, 0x10213f], third: [0xffffff, 0xf26a1b, 0xffffff], gk: [0x16a3d9, 0x111111], form: '4-2-3-1', r: { pace: 84, shot: 82, pass: 81, def: 72, gk: 74 }, tactic: 2, style: 'Flair', star: 'MID', flair: 4, names: ['ES', 'LA'] },
  { name: 'Lakeshore Union', short: 'LKU', home: [0x1b2c5a, 0xffffff, 0x1b2c5a], away: [0xd7dee6, 0x1b2c5a, 0xd7dee6], third: [0xf4c430, 0x1b2c5a, 0xf4c430], gk: [0xe84393, 0x111111], form: '4-4-2', r: { pace: 76, shot: 73, pass: 72, def: 75, gk: 74 }, tactic: 0, style: 'Long ball', star: 'FWD', flair: -1, names: ['LA', 'EN'] },
  { name: 'Pinecrest Forest', short: 'PCF', home: [0x0f4d2f, 0xd9a520, 0x0f4d2f], away: [0xe9c46a, 0x0f4d2f, 0xe9c46a], third: [0xffffff, 0x0f4d2f, 0xffffff], gk: [0xe74c3c, 0x111111], form: '3-4-3', r: { pace: 79, shot: 75, pass: 74, def: 74, gk: 76 }, tactic: 2, style: 'Pressing', star: 'MID', flair: 0, names: ['DE', 'NO'] },
];
const SKINS = [0xf1c9a5, 0xe0ac69, 0xc68642, 0x8d5524, 0x5c3a21, 0xffdbac, 0xd8a47f];
// black, dark brown, brown, auburn, blonde, near-black, jet, light brown, ginger, platinum
const HAIRS = [0x1b1b1b, 0x3b2412, 0x6b4423, 0xa0522d, 0xd9b36c, 0x2a2a2a, 0x111111, 0x8b5e34, 0xb3561f, 0xe6d3a3];
// surname pools by region (common family names, no real players' full identities)
const NAMEPOOLS = {
  EN: `Ashby,Barlow,Bramwell,Calloway,Cartwright,Dawson,Ellery,Fairclough,Garside,Hadley,Hollis,Kendrick,Lacey,Merriman,Oakes,Pennock,Radcliffe,Shelby,Thorne,Underwood,Whitlock,Yardley,Brookes,Carver,Dalton,Hale,Marsh,Pike,Holloway,Blackwood,Coulson,Denholm,Everitt,Foxley,Gresham,Hartley,Ingram,Kirkby,Lowther,Mayhew,Pryor,Rowntree,Selby,Wainwright`,
  IE: `Brennan,Quinlan,Doherty,Kilbride,Mulvey,Callaghan,Gorman,Hartigan,Moloney,Rafferty,Devlin,Fahey,Geraghty,Lenihan,Nolan,O'Dowd,O'Hara,Phelan,Regan,Scanlon,Tobin,Cassidy,Flood,Kinsella,Mulligan,Tuohy`,
  FR: `Aubert,Chevalier,Delorme,Fabre,Garnier,Lacombe,Marchand,Noël,Perrin,Renaud,Sauvage,Tissot,Vasseur,Arnaud,Blanchard,Carpentier,Duval,Fournier,Girard,Lemaire,Moreau,Rousseau,Petit,Morel,Dubois,Joubert,Lebrun,Masson`,
  IT: `Bellandi,Caruso,D'Amico,Esposito,Ferraresi,Lombardi,Mancuso,Nardelli,Orsini,Ricci,Santoro,Tedesco,Vitale,Benedetti,Colombo,De Luca,Fabbri,Galli,Moretti,Rinaldi,Sartori,Bianchi,Ferro,Gallo,Romano,Silvano,Leone,Marini`,
  ES: `Arrieta,Belmonte,Echeverri,Galdós,Ibarra,Lozada,Mendívil,Olmedo,Quiroga,Rendón,Salcedo,Tovar,Urrutia,Zubieta,Aranda,Bustos,Cifuentes,Espina,Fuenmayor,Garrido,Iturbe,Montiel,Moreno,Ortega,Navarro,Prieto,Solís,Vega`,
  PT: `Albuquerque,Barreto,Cardoso,Dornelas,Esteves,Gouveia,Lacerda,Macedo,Nogueira,Peixoto,Rebelo,Sampaio,Teixeira,Valadares,Brandão,Fontes,Medeiros,Pinheiro,Serrano,Tavares,Vasconcelos,Duarte,Pereira,Azevedo,Bezerra,Freitas,Guimarães`,
  LA: `Restrepo,Mosquera,Arango,Cabrera,Delgado,Figueroa,Gaitán,Hurtado,Jaramillo,Londoño,Murillo,Palacios,Quintero,Rincón,Sosa,Vargas,Zapata,Acosta,Bermúdez,Correa,Espinoza,Ledesma,Maldonado,Peralta,Villalba,Reyes,Castro`,
  DE: `Eckhardt,Falk,Hoffmann,Kranz,Lindemann,Neumann,Pohl,Reinholt,Tillmann,Voss,Wendt,Zeller,Hartmann,Krüger,Weber,Kessler,Brandl,Engel,Fuchs,Graf,Haas,Jäger,Lorenz,Seidel,Ulrich,Winkler`,
  NL: `Achterberg,Dekker,Gerritsen,Jansen,Meijer,Schuurman,de Groot,van Leeuwen,Vermeulen,Visser,Brouwer,Kuipers,Bakker,Hendriks,Mulder,Postma,Smit,Veenstra,Wouters,van Dam,Kramer,de Wit`,
  NO: `Aaberg,Bergström,Dahl,Ekdahl,Fjeld,Grahn,Haugland,Isaksen,Kvist,Lindahl,Moberg,Nygaard,Östlund,Sandvik,Törnqvist,Vik,Wiklund,Holmberg,Sundqvist,Lindqvist,Nyberg,Ekberg,Salo,Virtanen,Koskinen,Laine,Heikkinen,Holm,Larsen,Lund,Jensen`,
  SL: `Andrić,Babić,Cvetko,Filipek,Grabowski,Horvat,Ivanko,Jankowski,Lazarov,Marek,Novak,Orlov,Petrović,Radek,Sokol,Tomić,Vuković,Wójcik,Kowal,Varga,Bartoš,Hlinka,Dvořák,Simić,Kostadinov,Pavlenko,Zorić,Németh,Kaminski`,
  WA: `Abara,Adeyemi,Agyei,Asante,Danso,Fofana,Koné,Mensah,Nwosu,Okafor,Osei,Oduya,Sarr,Diallo,Camara,Ndiaye,Owusu,Badu,Nnamdi,Ekwueme,Adebayo,Akande,Bamba,Doumbia,Boakye,Chukwu,Darko,Ofori,Quaye,Sowah,Ansah,Amankwah`,
  EA: `Tanaka,Sato,Nakamura,Mori,Fujita,Hayashi,Ishida,Kimura,Matsuda,Ono,Saito,Takeda,Yamada,Kang,Seo,Choi,Han,Jeong,Kwon,Lim,Yoon,Shin,Baek,Arai,Morita`,
  TR: `Aksoy,Demir,Erdem,Kaya,Öztürk,Yılmaz,Çelik,Arslan,Haddad,Khalil,Mansour,Nasser,Saleh,Rahimi,Karimi,Farahani,Tahiri,Bensaïd,Amrani,Idrissi,Belkacem,Doğan,Kurt,Polat,Aydın,Şimşek,Bakri,Hamdan`,
};
for (const k in NAMEPOOLS) NAMEPOOLS[k] = NAMEPOOLS[k].split(',');
const SURNAMES = [].concat(...Object.values(NAMEPOOLS));
// skin tone weights per region (index into SKINS) and how often light hair shows up there
const SKIN_W = { EN: [3, 1, .6, .8, .8, 3, 1.5], IE: [4, .5, .3, .3, .3, 4, 1], FR: [2.5, 1, 1, 1.5, 1.5, 2, 1.5], IT: [3, 2, .8, .3, .3, 1.5, 3], ES: [2.5, 2.5, 1, .3, .2, 1, 3], PT: [1.5, 2.5, 2, 1.2, .8, .5, 2.5], LA: [1, 2.5, 2.5, 1.5, .8, .3, 2.5], DE: [3.5, 1, .5, .5, .5, 3, 1.5], NL: [3, 1, .6, 1, 1, 2.5, 1.5], NO: [3, .4, .2, .3, .3, 5, 1], SL: [3.5, 1, .3, .2, .1, 3, 2], WA: [0, .2, 1, 3, 4, 0, .3], EA: [3, 2, .3, 0, 0, 2, 2.5], TR: [1.5, 3, 2, .6, .3, .5, 3] };
const FAIR = { NO: 1, DE: .7, NL: .7, IE: .65, EN: .5, SL: .5, FR: .3, IT: .2, ES: .15, PT: .12, LA: .1, TR: .06, EA: 0, WA: 0 };
function pickW(R, w) { let s = 0; for (const x of w) s += x; let t = R() * s; for (let i = 0; i < w.length; i++) { t -= w[i]; if (t <= 0) return i; } return w.length - 1; }
// position from the formation slot, and what each position is good / bad at: [pace, shot, pass, def]
function posOf(s) {
  const x = s[0], w = Math.abs(s[1]), side = s[1] < 0 ? 'L' : 'R';
  if (s[2] === 'GK') return 'GK';
  if (s[2] === 'DEF') return w >= 0.7 ? side + (x > 0.25 ? 'WB' : 'B') : 'CB';
  if (s[2] === 'MID') return w >= 0.7 ? side + 'M' : x <= 0.38 && w <= 0.3 ? 'CDM' : x >= 0.54 && w < 0.3 ? 'CAM' : 'CM';
  return w >= 0.5 ? side + 'W' : 'ST';
}
const POS_ADJ = { CB: [-5, -18, -7, 7], LB: [3, -12, -2, 2], RB: [3, -12, -2, 2], LWB: [5, -10, 0, 0], RWB: [5, -10, 0, 0], CDM: [-3, -8, 3, 4], CM: [-1, -3, 5, -3], CAM: [1, 4, 7, -14], LM: [5, -1, 2, -9], RM: [5, -1, 2, -9], LW: [7, 3, 0, -24], RW: [7, 3, 0, -24], ST: [2, 8, -5, -25] };
const FLAIR_POS = { LW: 3, RW: 3, CAM: 3, LM: 2, RM: 2, ST: 1, CB: -4, GK: -6 };

// Squad of 11 per club (seeded, so names stay the same every match; surnames are unique across the league)
const SQUADS = {};
function buildSquads() {
  const used = new Set(), regions = Object.keys(NAMEPOOLS);
  TEAMS.forEach((T, id) => {
    const R = rng(4242 + id * 7919), form = FORMATIONS[T.form], r = T.r, j = () => (R() - 0.5) * 5;
    // quality spread: one star in the club's key line, a few good players, a couple of weaker ones
    const tiers = [7, 4, 3, 2, 1, 0, 0, -1, -3, -5];
    for (let i = tiers.length - 1; i > 0; i--) { const k = Math.floor(R() * (i + 1)); [tiers[i], tiers[k]] = [tiers[k], tiers[i]]; }
    const stars = form.map((s, i) => i).filter(i => i > 0 && form[i][2] === T.star);
    if (stars.length) { const si = stars[Math.floor(R() * stars.length)] - 1, k = tiers.indexOf(7); [tiers[si], tiers[k]] = [tiers[k], tiers[si]]; }
    SQUADS[id] = form.map((s, i) => {
      const u = R(), reg = u < 0.58 ? T.names[0] : u < 0.82 ? T.names[1] : regions[Math.floor(R() * regions.length)];
      let pool = NAMEPOOLS[reg].filter(n => !used.has(n)); if (!pool.length) pool = SURNAMES.filter(n => !used.has(n));
      const name = pool[Math.floor(R() * pool.length)]; used.add(name);
      const role = s[2], pos = posOf(s), tier = i === 0 ? Math.round(R() * 5 - 2) : tiers[i - 1];
      let a;
      if (role === 'GK') a = { pace: r.pace - 16 + j(), shot: r.shot - 34 + j(), pass: r.pass - 14 + j(), def: r.def - 14 + j(), gk: r.gk + tier + j() };
      else { const d = POS_ADJ[pos]; a = { pace: r.pace + d[0] + tier + j(), shot: r.shot + d[1] + tier + j(), pass: r.pass + d[2] + tier + j(), def: r.def + d[3] + tier + j(), gk: 30 + R() * 12 }; }
      for (const k in a) a[k] = clamp(Math.round(a[k]), 30, 97);
      a.ctrl = clamp(Math.round((a.pass + a.shot + a.pace) / 3 + (FLAIR_POS[pos] || 0) + (T.flair || 0)), 30, 97);
      const si = pickW(R, SKIN_W[reg]), f = FAIR[reg];
      const hi = si >= 2 && si <= 4 || reg === 'EA' ? pickW(R, [5, 2, .5, 0, 0, 4, 5, .3, 0, .15]) : pickW(R, [2, 3, 2.5, .4 + f, 2.6 * f, 1.4, 1, 1.4 + f, .9 * f, 1.1 * f]);
      return { name, role, pos, region: reg, attrs: a, skin: SKINS[si], hair: HAIRS[hi], hairStyle: Math.floor(R() * 3) };
    });
  });
}
function squadOf(teamId) { if (!SQUADS[teamId]) buildSquads(); return SQUADS[teamId]; }
// pick the players for a smaller team size: the keeper + the best fit for each slot; players keep their shirt numbers
const ROLE_FIT = { DEF: a => a.def + a.pace * 0.3, MID: a => a.pass + (a.shot + a.def) * 0.25, FWD: a => a.shot + a.pace * 0.5 };
function lineup(teamId, mode) {
  const sq = squadOf(teamId), T = TEAMS[teamId], n11 = NUMBERS[T.form];
  if (mode === 11) return { form: T.form, players: sq, nums: n11 };
  const form = FORMATIONS[String(mode)], left = sq.slice(1), out = [sq[0]], nums = [n11[0]];
  for (let i = 1; i < form.length; i++) {
    const role = form[i][2], fit = ROLE_FIT[role] || ROLE_FIT.MID; let k = 0, best = -1e9;
    left.forEach((p, j) => { const v = (p.role === role ? 1000 : 0) + fit(p.attrs); if (v > best) { best = v; k = j; } });
    const p = left.splice(k, 1)[0]; out.push(p); nums.push(n11[sq.indexOf(p)]);
  }
  return { form: String(mode), players: out, nums };
}
// kits clash when the shirts are close (also as a red-green colour-blind player sees them), or close-ish with the same shorts
function kitClash(a, b) {
  const s = colDist(a[0], b[0]);
  return s < 90 || cbDist(a[0], b[0]) < 38 && Math.abs(lum(a[0]) - lum(b[0])) < 0.2 || s < 100 && colDist(a[1], b[1]) < 40;
}
const kitGap = (a, b) => Math.min(colDist(a[0], b[0]), cbDist(a[0], b[0]) * 1.6) + 0.3 * colDist(a[1], b[1]);
// keepers wear a colour neither outfield side (nor the other keeper) is wearing
const GK_KITS = [0x2ecc71, 0xff7043, 0x26a65b, 0xf2c12e, 0x8e44ad, 0xe74c3c, 0x16a3d9, 0xf39c12, 0xe84393, 0x2c3e50, 0xb8e986, 0x111111, 0xeeeeee];
function keeperKit(T, own, opp, other) {
  const gap = (c, s) => Math.min(colDist(c, s), cbDist(c, s) * 1.6), cands = [T.gk[0]].concat(GK_KITS);
  // the two keepers stand at opposite ends, so matching each other matters less than matching the outfield shirts
  const near = c => Math.min(gap(c, own[0]), gap(c, opp[0]), other ? gap(c, other[0]) + 25 : 1e9);
  let c = cands.find(x => near(x) >= 50);
  if (c == null) c = cands.reduce((b, x) => (near(x) > near(b) ? x : b));
  return [c, c === T.gk[0] ? T.gk[1] : 0x111111, c];
}
// kits: the home side wears the kit it picked, the away side changes (away, then third) when the shirts clash
function chooseKits(h, a, homeKit = 'home') {
  const H = TEAMS[h], A = TEAMS[a], hk = (homeKit === 'away' ? H.away : H.home).slice();
  const opts = [['home', A.home], ['away', A.away], ['third', A.third]].filter(o => o[1]);
  let pick = opts.find(o => !kitClash(hk, o[1]));
  if (!pick) pick = opts.reduce((b, o) => (kitGap(hk, o[1]) > kitGap(hk, b[1]) ? o : b));
  const ak = pick[1].slice();
  hk.which = homeKit === 'away' ? 'away' : 'home'; ak.which = pick[0];
  hk.gk = keeperKit(H, hk, ak, null); ak.gk = keeperKit(A, ak, hk, hk.gk);
  return [hk, ak];
}
