// Phone numbers for the Nexus Call keypad: countries, E.164 cleanup, and numbers we never dial. Pure, no DOM.

// iso:dial code:name — NANP countries carry their area code so "+1242…" shows as the Bahamas.
const RAW =
  "AF:93:Afghanistan;AL:355:Albania;DZ:213:Algeria;AS:1684:American Samoa;AD:376:Andorra;AO:244:Angola;AI:1264:Anguilla;AG:1268:Antigua and Barbuda;AR:54:Argentina;AM:374:Armenia;AW:297:Aruba;AU:61:Australia;AT:43:Austria;AZ:994:Azerbaijan;" +
  "BS:1242:Bahamas;BH:973:Bahrain;BD:880:Bangladesh;BB:1246:Barbados;BY:375:Belarus;BE:32:Belgium;BZ:501:Belize;BJ:229:Benin;BM:1441:Bermuda;BT:975:Bhutan;BO:591:Bolivia;BA:387:Bosnia and Herzegovina;BW:267:Botswana;BR:55:Brazil;VG:1284:British Virgin Islands;BN:673:Brunei;BG:359:Bulgaria;BF:226:Burkina Faso;BI:257:Burundi;" +
  "KH:855:Cambodia;CM:237:Cameroon;CA:1:Canada;CV:238:Cape Verde;KY:1345:Cayman Islands;CF:236:Central African Republic;TD:235:Chad;CL:56:Chile;CN:86:China;CO:57:Colombia;KM:269:Comoros;CG:242:Congo;CD:243:Congo (DR);CK:682:Cook Islands;CR:506:Costa Rica;CI:225:Cote d'Ivoire;HR:385:Croatia;CU:53:Cuba;CW:599:Curacao;CY:357:Cyprus;CZ:420:Czechia;" +
  "DK:45:Denmark;DJ:253:Djibouti;DM:1767:Dominica;DO:1809:Dominican Republic;EC:593:Ecuador;EG:20:Egypt;SV:503:El Salvador;GQ:240:Equatorial Guinea;ER:291:Eritrea;EE:372:Estonia;SZ:268:Eswatini;ET:251:Ethiopia;" +
  "FK:500:Falkland Islands;FO:298:Faroe Islands;FJ:679:Fiji;FI:358:Finland;FR:33:France;GF:594:French Guiana;PF:689:French Polynesia;GA:241:Gabon;GM:220:Gambia;GE:995:Georgia;DE:49:Germany;GH:233:Ghana;GI:350:Gibraltar;GR:30:Greece;GL:299:Greenland;GD:1473:Grenada;GP:590:Guadeloupe;GU:1671:Guam;GT:502:Guatemala;GG:44:Guernsey;GN:224:Guinea;GW:245:Guinea-Bissau;GY:592:Guyana;" +
  "HT:509:Haiti;HN:504:Honduras;HK:852:Hong Kong;HU:36:Hungary;IS:354:Iceland;IN:91:India;ID:62:Indonesia;IR:98:Iran;IQ:964:Iraq;IE:353:Ireland;IM:44:Isle of Man;IL:972:Israel;IT:39:Italy;JM:1876:Jamaica;JP:81:Japan;JE:44:Jersey;JO:962:Jordan;" +
  "KZ:7:Kazakhstan;KE:254:Kenya;KI:686:Kiribati;XK:383:Kosovo;KW:965:Kuwait;KG:996:Kyrgyzstan;LA:856:Laos;LV:371:Latvia;LB:961:Lebanon;LS:266:Lesotho;LR:231:Liberia;LY:218:Libya;LI:423:Liechtenstein;LT:370:Lithuania;LU:352:Luxembourg;" +
  "MO:853:Macao;MG:261:Madagascar;MW:265:Malawi;MY:60:Malaysia;MV:960:Maldives;ML:223:Mali;MT:356:Malta;MH:692:Marshall Islands;MQ:596:Martinique;MR:222:Mauritania;MU:230:Mauritius;YT:262:Mayotte;MX:52:Mexico;FM:691:Micronesia;MD:373:Moldova;MC:377:Monaco;MN:976:Mongolia;ME:382:Montenegro;MS:1664:Montserrat;MA:212:Morocco;MZ:258:Mozambique;MM:95:Myanmar;" +
  "NA:264:Namibia;NR:674:Nauru;NP:977:Nepal;NL:31:Netherlands;NC:687:New Caledonia;NZ:64:New Zealand;NI:505:Nicaragua;NE:227:Niger;NG:234:Nigeria;NU:683:Niue;KP:850:North Korea;MK:389:North Macedonia;MP:1670:Northern Mariana Islands;NO:47:Norway;OM:968:Oman;" +
  "PK:92:Pakistan;PW:680:Palau;PS:970:Palestine;PA:507:Panama;PG:675:Papua New Guinea;PY:595:Paraguay;PE:51:Peru;PH:63:Philippines;PL:48:Poland;PT:351:Portugal;PR:1787:Puerto Rico;QA:974:Qatar;RE:262:Reunion;RO:40:Romania;RU:7:Russia;RW:250:Rwanda;" +
  "BL:590:Saint Barthelemy;SH:290:Saint Helena;KN:1869:Saint Kitts and Nevis;LC:1758:Saint Lucia;MF:590:Saint Martin;PM:508:Saint Pierre and Miquelon;VC:1784:Saint Vincent and the Grenadines;WS:685:Samoa;SM:378:San Marino;ST:239:Sao Tome and Principe;SA:966:Saudi Arabia;SN:221:Senegal;RS:381:Serbia;SC:248:Seychelles;SL:232:Sierra Leone;SG:65:Singapore;SX:1721:Sint Maarten;SK:421:Slovakia;SI:386:Slovenia;SB:677:Solomon Islands;SO:252:Somalia;ZA:27:South Africa;KR:82:South Korea;SS:211:South Sudan;ES:34:Spain;LK:94:Sri Lanka;SD:249:Sudan;SR:597:Suriname;SE:46:Sweden;CH:41:Switzerland;SY:963:Syria;" +
  "TW:886:Taiwan;TJ:992:Tajikistan;TZ:255:Tanzania;TH:66:Thailand;TL:670:Timor-Leste;TG:228:Togo;TK:690:Tokelau;TO:676:Tonga;TT:1868:Trinidad and Tobago;TN:216:Tunisia;TR:90:Turkey;TM:993:Turkmenistan;TC:1649:Turks and Caicos;TV:688:Tuvalu;" +
  "UG:256:Uganda;UA:380:Ukraine;AE:971:United Arab Emirates;GB:44:United Kingdom;US:1:United States;VI:1340:US Virgin Islands;UY:598:Uruguay;UZ:998:Uzbekistan;VU:678:Vanuatu;VA:379:Vatican City;VE:58:Venezuela;VN:84:Vietnam;WF:681:Wallis and Futuna;EH:212:Western Sahara;YE:967:Yemen;ZM:260:Zambia;ZW:263:Zimbabwe";

export type Country = { iso: string; dial: string; name: string; flag: string };

const flagOf = (iso: string) => String.fromCodePoint(...[...iso.toUpperCase()].map((c) => 0x1f1e6 + c.charCodeAt(0) - 65));

export const COUNTRIES: Country[] = RAW.split(";").map((row) => {
  const [iso, dial, ...name] = row.split(":");
  return { iso: iso!, dial: dial!, name: name.join(":"), flag: flagOf(iso!) };
});

export const countryByIso = (iso: string): Country | undefined => COUNTRIES.find((c) => c.iso === iso.toUpperCase());

/** Countries that keep the leading 0 after the country code (Italy's landlines). */
const KEEP_ZERO = new Set(["IT", "SM", "VA"]);

/** Numbers we never place from Nexus: premium-rate, satellite, shared-cost and well-known toll-fraud ranges. */
const BLOCKED_PREFIXES = [
  "1900", "1976", "1809976", // US premium
  "449", "4470", "44843", "44844", "44845", "44871", "44872", "44873", "44981", "44982", "44983", // UK premium / personal / shared cost
  "882", "883", "881", "870", "871", "872", "873", "874", "878", "979", // satellite, international networks, premium shared-cost
];

export function isBlockedNumber(e164: string): boolean {
  const d = e164.replace(/^\+/, "");
  return BLOCKED_PREFIXES.some((p) => d.startsWith(p));
}

/** Shared dial codes belong to one main country in the list. */
const PREFERRED: Record<string, string> = { "1": "US", "44": "GB", "7": "RU", "212": "MA", "262": "RE", "590": "GP" };

/** The country a number belongs to: longest matching dial code wins. */
export function countryOfNumber(e164: string): Country | undefined {
  const d = e164.replace(/^\+/, "");
  let best: Country | undefined;
  for (const c of COUNTRIES) {
    if (!d.startsWith(c.dial)) continue;
    if (!best || c.dial.length > best.dial.length || (c.dial.length === best.dial.length && PREFERRED[c.dial] === c.iso)) best = c;
  }
  return best;
}

/**
 * Turn what someone typed into "+<digits>" or null.
 * "+36 30 123 4567", "0036301234567" and (with country HU) "06 30 123 4567" all work.
 */
export function toE164(input: string, defaultIso = "US"): string | null {
  let s = input.trim();
  if (!s || s.length > 40) return null;
  if (/[^\d\s()+\-.]/.test(s)) return null; // letters and other junk: not a number
  const plus = s.startsWith("+");
  let digits = s.replace(/\D/g, "");
  if (!digits) return null;
  if (!plus) {
    if (digits.startsWith("00")) digits = digits.slice(2);
    else {
      const c = countryByIso(defaultIso);
      if (!c) return null;
      if (c.iso === "HU") digits = digits.replace(/^06/, ""); // Hungary dials 06 at home
      else if (!KEEP_ZERO.has(c.iso)) digits = digits.replace(/^0+/, "");
      if (c.dial === "1" && digits.length === 11 && digits.startsWith("1")) digits = digits.slice(1);
      digits = c.dial + digits;
    }
  }
  if (digits.length < 8 || digits.length > 15 || digits.startsWith("0")) return null;
  return "+" + digits;
}

/** "+36301234567" → "+36 30 123 4567"-style grouping (readable, not country-exact). */
export function prettyNumber(e164: string): string {
  const c = countryOfNumber(e164);
  const d = e164.replace(/^\+/, "");
  if (!c) return e164;
  const rest = d.slice(c.dial.length);
  const groups = rest.replace(/(\d{3})(?=\d)/g, "$1 ").trim();
  return `+${c.dial} ${groups}`;
}

export const DTMF_KEYS: { key: string; sub: string }[] = [
  { key: "1", sub: "" }, { key: "2", sub: "ABC" }, { key: "3", sub: "DEF" },
  { key: "4", sub: "GHI" }, { key: "5", sub: "JKL" }, { key: "6", sub: "MNO" },
  { key: "7", sub: "PQRS" }, { key: "8", sub: "TUV" }, { key: "9", sub: "WXYZ" },
  { key: "*", sub: "" }, { key: "0", sub: "+" }, { key: "#", sub: "" },
];

/** mm:ss for a running call. */
export function callClock(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${String(Math.floor(s / 60)).padStart(2, "0")}:${String(s % 60).padStart(2, "0")}`;
}
