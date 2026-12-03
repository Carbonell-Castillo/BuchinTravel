import { LOCALE } from "./dates";

/** Códigos ISO 3166-1 alfa-2. Los nombres salen de Intl en español. */
const CODES =
  "AD AE AF AG AL AM AO AR AT AU AW AZ BA BB BD BE BF BG BH BI BJ BM BN BO BR BS BT BW BY BZ CA CD CF CG CH CI CK CL CM CN CO CR CU CV CW CY CZ DE DJ DK DM DO DZ EC EE EG ER ES ET FI FJ FM FO FR GA GB GD GE GF GH GI GL GM GN GP GQ GR GT GU GW GY HK HN HR HT HU ID IE IL IN IQ IR IS IT JM JO JP KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MG MH MK ML MM MN MO MQ MR MT MU MV MW MX MY MZ NA NC NE NG NI NL NO NP NR NZ OM PA PE PF PG PH PK PL PR PS PT PW PY QA RE RO RS RU RW SA SB SC SD SE SG SI SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TG TH TJ TL TM TN TO TR TT TV TW TZ UA UG US UY UZ VA VC VE VG VI VN VU WS XK YE ZA ZM ZW".split(
    " "
  );

let names: Intl.DisplayNames | null = null;

export function countryName(code: string | null | undefined): string {
  if (!code) return "";
  try {
    names ??= new Intl.DisplayNames([LOCALE], { type: "region" });
    return names.of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

export interface CountryOption {
  code: string;
  name: string;
}

let cached: CountryOption[] | null = null;

export function countryOptions(): CountryOption[] {
  cached ??= CODES.map((code) => ({ code, name: countryName(code) })).sort((a, b) => a.name.localeCompare(b.name, LOCALE));
  return cached;
}

/** Moneda más probable de cada país (para sugerir al registrar gastos) */
export const COUNTRY_CURRENCY: Record<string, string> = {
  MX: "MXN", US: "USD", CA: "CAD", ES: "EUR", FR: "EUR", IT: "EUR", DE: "EUR", PT: "EUR", NL: "EUR", BE: "EUR",
  AT: "EUR", GR: "EUR", IE: "EUR", FI: "EUR", GB: "GBP", CH: "CHF", JP: "JPY", KR: "KRW", CN: "CNY", TH: "THB",
  VN: "VND", ID: "IDR", SG: "SGD", AU: "AUD", NZ: "NZD", BR: "BRL", AR: "ARS", CL: "CLP", CO: "COP", PE: "PEN",
  CR: "CRC", GT: "GTQ", CU: "CUP", DO: "DOP", TR: "TRY", AE: "AED", EG: "EGP", MA: "MAD", IN: "INR", CZ: "CZK",
  HU: "HUF", PL: "PLN", SE: "SEK", NO: "NOK", DK: "DKK", IS: "ISK", HR: "EUR", ZA: "ZAR", PH: "PHP", MY: "MYR",
};

export const CURRENCIES = [
  "MXN", "USD", "EUR", "GBP", "JPY", "CAD", "CHF", "KRW", "CNY", "THB", "AUD", "NZD", "BRL", "ARS", "CLP", "COP",
  "PEN", "CRC", "GTQ", "DOP", "TRY", "AED", "EGP", "MAD", "INR", "SGD", "IDR", "VND", "CZK", "HUF", "PLN", "SEK",
  "NOK", "DKK", "ISK", "ZAR", "PHP", "MYR",
];
