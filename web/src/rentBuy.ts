// What renting and buying a similar home cost, month by month. No forecast: prices and rents
// stay as they are unless the visitor says otherwise.

export interface RentBuyInput {
  price: number;
  /** Yearly. */
  rent: number;
  /** Per cent of the price. 100 means no mortgage. */
  deposit: number;
  /** Per cent a year. */
  rate: number;
  loanYears: number;
  stay: number;
  /** Service charge in AED a year. */
  service: number;
  /** Repairs, per cent of the price a year. */
  upkeep: number;
  /** Agent's fee when selling, per cent. */
  selling: number;
  /** What savings could earn, per cent a year. */
  savings: number;
  priceGrowth: number;
  rentGrowth: number;
}

export const MAX_YEARS = 25;
/** The usual limits for a first home: 80% of the price up to AED 5 million, 70% above. */
export const LARGE_PRICE = 5_000_000;
export const minDeposit = (price: number): number => (price > LARGE_PRICE ? 30 : 20);

/** Dirhams per sq ft a year, for a home whose own charge isn't known: about the middle of the approved charges on building pages in December 2026. */
export const serviceRate = (type: string): number => (type === "apartment" ? 18 : 4);
export const DEFAULTS = { deposit: 20, rate: 4.25, loanYears: 25, stay: 5, upkeep: 0.5, selling: 2.1, savings: 3, priceGrowth: 0, rentGrowth: 0 } as const;

/** 2% plus 5% VAT. */
const BUYING_AGENT = 0.021;
const TRANSFER = 0.04;
/** 5% plus 5% VAT, once. */
const LETTING_AGENT = 0.0525;
const EJARI = 220;

export function buyingFees(price: number, loan: number): number {
  const trustee = price >= 500_000 ? 4_200 : 2_100;
  const deed = 270;
  // Registering the mortgage, the bank's 1% plus VAT, and a valuation.
  const mortgage = loan > 0 ? loan * 0.0025 + 270 + loan * 0.0105 + 3_150 : 0;
  return price * (TRANSFER + BUYING_AGENT) + trustee + deed + mortgage;
}

export function monthlyPayment(loan: number, rate: number, years: number): number {
  const monthly = rate / 1200;
  return monthly === 0 ? loan / (years * 12) : loan * monthly / (1 - (1 + monthly) ** -(years * 12));
}

/** Costs if you leave after `year` years. The parts add up to the total. */
export interface YearCosts {
  year: number;
  buy: { total: number; fees: number; interest: number; running: number; selling: number; /** Negative when the home gained value. */ value: number; savings: number };
  rent: { total: number; rent: number; fees: number; savings: number };
}

export function rentOrBuy(input: RentBuyInput, years = MAX_YEARS): YearCosts[] {
  const { price } = input;
  const loan = price * (1 - input.deposit / 100);
  const fees = buyingFees(price, loan);
  const payment = monthlyPayment(loan, input.rate, input.loanYears);
  const earns = (1 + input.savings / 100) ** (1 / 12);
  const moving = input.rent * LETTING_AGENT + EJARI;
  const running = (input.service + price * input.upkeep / 100) / 12;

  let balance = loan;
  let interest = 0;
  // Money paid so far, and what it would be worth had it been saved.
  let bought = price - loan + fees;
  let boughtSaved = bought;
  let rented = moving;
  let rentedSaved = moving;
  const result: YearCosts[] = [];
  for (let month = 1; month <= years * 12; month++) {
    const charged = balance * input.rate / 1200;
    const paid = Math.min(payment, balance + charged);
    interest += charged;
    balance = Math.max(0, balance + charged - paid);
    // Rounding leaves a fraction of a dirham at the end.
    if (balance < 0.01) balance = 0;
    const rent = input.rent / 12 * (1 + input.rentGrowth / 100) ** Math.floor((month - 1) / 12);
    bought += paid + running;
    boughtSaved = boughtSaved * earns + paid + running;
    rented += rent;
    rentedSaved = rentedSaved * earns + rent;
    if (month % 12 !== 0) continue;
    const year = month / 12;
    const value = price * (1 + input.priceGrowth / 100) ** year;
    // Banks can charge up to 1% of what's left, and no more than AED 10,000.
    const selling = value * input.selling / 100 + Math.min(balance * 0.01, 10_000);
    const buy = { fees, interest, running: running * month, selling, value: price - value, savings: boughtSaved - bought };
    const rentParts = { rent: rented - moving, fees: moving, savings: rentedSaved - rented };
    result.push({
      year,
      buy: { ...buy, total: buy.fees + buy.interest + buy.running + buy.selling + buy.value + buy.savings },
      rent: { ...rentParts, total: rentParts.rent + rentParts.fees + rentParts.savings },
    });
  }
  return result;
}

/** The first year from which buying costs less and stays that way, or null. */
export function cheaperFrom(costs: YearCosts[]): number | null {
  let from: number | null = null;
  for (const { year, buy, rent } of costs) from = buy.total <= rent.total ? from ?? year : null;
  return from;
}

/** The yearly price change at which both cost the same after the stay. Null outside -20% to 30%. */
export function evenGrowth(input: RentBuyInput): number | null {
  const gap = (priceGrowth: number) => {
    const last = rentOrBuy({ ...input, priceGrowth }, input.stay).at(-1)!;
    return last.buy.total - last.rent.total;
  };
  let low = -20;
  let high = 30;
  if (gap(low) < 0 || gap(high) > 0) return null;
  for (let i = 0; i < 40; i++) {
    const middle = (low + high) / 2;
    if (gap(middle) > 0) low = middle;
    else high = middle;
  }
  return (low + high) / 2;
}
