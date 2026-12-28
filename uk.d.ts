export type Nation = 'england' | 'scotland' | 'wales' | 'northern-ireland'
export type PayPeriod = 'annual' | 'monthly' | 'weekly'
export type StudentLoanPlan = 'plan1' | 'plan2' | 'plan4' | 'plan5' | 'postgraduate'
export type Topic =
  | 'income-tax-and-ni' | 'dividend-tax' | 'capital-gains-tax' | 'student-loans' | 'child-benefit-charge' | 'self-employed-ni'
  | 'payments-on-account' | 'pension-annual-allowance' | 'vat-registration' | 'sdlt' | 'lbtt' | 'ltt' | 'minimum-wage'
  | 'statutory-pay' | 'redundancy' | 'bank-holidays'
/** YYYY-MM-DD */
export type DateString = string
/** YYYY-MM-DD, or a tax year such as "2026-27" */
export type DateOrTaxYear = string

export interface Figures {
  topic: Topic
  label: string
  validFrom: DateString
  validUntil: DateString
  /** The day these figures were last compared with their sources. */
  checkedOn: DateString
  /** Figures used that were still proposals on that day. */
  notFinal: { what: string; note: string; expected: string }[]
  sources: { label: string; url: string }[]
}
export interface Band { name?: string; from: number; to: number; rate: number; tax: number }

/** No checked figure covers the date asked for. */
export class NoFiguresError extends RangeError {}

/** A copy of the file in force on a date. */
export function figuresFor(topic: Topic, date?: DateOrTaxYear): any

export function stampDuty(input: {
  price: number
  nation: Nation
  buyer?: 'standard' | 'first-time' | 'additional'
  nonResident?: boolean
  property?: 'residential' | 'non-residential'
  /** The day the purchase completes. Today if left out. */
  date?: DateString
  /** The day contracts were exchanged, if it could keep an earlier rate. */
  contractDate?: DateString | null
}): { tax: 'SDLT' | 'LBTT' | 'LTT'; total: number; bands: Band[]; additionalDwellingSupplement: number; notes: string[]; figures: Figures }

export function takeHomePay(input: {
  /** Yearly pay before tax. */
  salary: number
  nation: Nation
  payPeriod?: PayPeriod
  pensionPercent?: number
  pensionOn?: 'qualifying-earnings' | 'salary'
  salarySacrifice?: boolean
  studentLoans?: StudentLoanPlan[]
  date?: DateOrTaxYear
}): {
  salary: number; pension: number; personalAllowance: number; taxableIncome: number; incomeTax: number; incomeTaxBands: Band[]
  nationalInsurance: number; studentLoan: number; postgraduateLoan: number; takeHome: number; takeHomePerPeriod: number; figures: Figures
}

export function studentLoan(input: { income: number; plans: StudentLoanPlan[]; payPeriod?: PayPeriod; date?: DateOrTaxYear }): {
  perPeriod: number; perYear: number; studentLoan: number; postgraduateLoan: number; figures: Figures
}

export function dividendTax(input: { dividends: number; otherIncome?: number; date?: DateOrTaxYear }): {
  dividendTax: number; otherIncomeTax: number; total: number; personalAllowance: number; personalAllowanceOnDividends: number; figures: Figures
}

export function capitalGainsTax(input: {
  gains: number
  /** Gains that qualify for Business Asset Disposal Relief, not included in `gains`. */
  reliefGains?: number
  /** Income after the Personal Allowance. */
  taxableIncome?: number
  date?: DateOrTaxYear
}): { total: number; taxableGains: number; exemptAmountUsed: number; figures: Figures }

export function childBenefitCharge(input: { adjustedNetIncome: number; children?: number; weeks?: number; date?: DateOrTaxYear }): {
  charge: number; percentage: number; childBenefit: number; left: number; figures: Figures
}

export function selfEmployedNationalInsurance(input: { profits: number; voluntaryClass2?: boolean; date?: DateOrTaxYear }): {
  total: number; class4: number; class2: number; class2TreatedAsPaid: boolean; figures: Figures
}

export function minimumWage(input: { age: number; apprentice?: 'no' | 'first-year' | 'later-year'; date?: DateString }): {
  hourly: number; band: 'adult' | 'age18to20' | 'under18' | 'apprentice'; figures: Figures
}

export function redundancyPay(input: {
  age: number
  /** Full years in the job. */
  years: number
  weeklyPay: number
  nation: Nation
  /** The day the job ends. Today if left out. */
  date?: DateString
}): { total: number; weeks: number; weeklyPayUsed: number; weeklyPayLimit: number; noticeWeeks: number; figures: Figures }

export function maternityPay(input: { dueDate: DateString; startDate: DateString; weeklyEarnings: number }): {
  /** Leaves out weeks with no published rate: see `weeksWithoutRate`. */
  total: number
  entitled: boolean
  weeks: { week: number; from: DateString; amount: number | null }[]
  weeksWithoutRate: number
  earningsThreshold: number
  qualifyingWeek: DateString
  jobStartedBy: DateString
  earliestStart: DateString
  figures: Figures[]
}

export function bankHolidays(input: { nation: Nation; year?: number }): { days: { date: DateString; name: string; substitute: boolean }[]; figures: Figures }
export function workingDays(input: { from: DateString; to: DateString; nation: Nation; countStart?: boolean }): { days: number; figures: Figures }
export function addWorkingDays(input: { from: DateString; days: number; nation: Nation }): { date: DateString; figures: Figures }
