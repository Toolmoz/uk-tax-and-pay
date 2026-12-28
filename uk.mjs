// UK tax and pay sums over dated figures, each linked to its official source.
// Every function takes one object, returns pounds rounded to the penny, and includes `figures`: which figures it used,
// the dates they cover, when they were last checked, what is not final and the pages they came from.
import { topics } from './data/index.mjs'

// Thrown when there is no checked figure for the date asked for. It never falls back to an older rate.
export class NoFiguresError extends RangeError {
  constructor(message) { super(message); this.name = 'NoFiguresError' }
}

const DAY = 86400000
const NATIONS = ['england', 'scotland', 'wales', 'northern-ireland']
const PERIODS = { annual: 1, monthly: 12, weekly: 52 }
const penny = value => Math.round(value * 100 + (value < 0 ? -1e-7 : 1e-7)) / 100
const sum = (list, key) => list.reduce((total, item) => total + item[key], 0)
const addDays = (iso, days) => new Date(Date.parse(iso) + days * DAY).toISOString().slice(0, 10)
const weekday = iso => new Date(iso).getUTCDay()
const todayInLondon = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
const isDate = value => /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value)) && addDays(value, 0) === value

// ---- Checking input ----
// Unknown names are refused, so a misspelt option cannot quietly give the wrong answer. An option set to undefined counts as left out.
function read(input, defaults) {
  for (const key of Object.keys(input ?? {})) if (!(key in defaults)) throw new TypeError(`Unknown option "${key}". Use ${Object.keys(defaults).join(', ')}.`)
  const values = { ...defaults }
  for (const [key, value] of Object.entries(input ?? {})) if (value !== undefined) values[key] = value
  for (const [key, value] of Object.entries(values)) if (value === REQUIRED) throw new TypeError(`"${key}" is required.`)
  return values
}
const REQUIRED = Symbol('required')
function amount(name, value, max = 1e9) {
  if (typeof value !== 'number' || !(value >= 0 && value <= max)) throw new RangeError(`"${name}" must be a number from 0 to ${max}.`)
}
function whole(name, value, min, max) {
  if (!Number.isInteger(value) || value < min || value > max) throw new RangeError(`"${name}" must be a whole number from ${min} to ${max}.`)
}
function oneOf(name, value, allowed) {
  if (!allowed.includes(value)) throw new RangeError(`"${name}" must be one of: ${allowed.join(', ')}.`)
}
function flag(name, value) {
  if (typeof value !== 'boolean') throw new TypeError(`"${name}" must be true or false.`)
}
function realDate(name, value) {
  if (typeof value !== 'string' || !isDate(value)) throw new RangeError(`"${name}" must be a real date, YYYY-MM-DD.`)
}

// ---- Choosing the figures ----
function choose(topic, date) {
  const versions = topics[topic]
  if (!versions) throw new RangeError(`Unknown topic "${topic}". Use one of: ${Object.keys(topics).join(', ')}.`)
  if (/^\d{4}[-/]\d{2}$/.test(date)) {
    const found = versions.find(item => item.taxYear === date.replace('/', '-'))
    if (found) return found
    if (!versions[0].taxYear) throw new RangeError(`"${topic}" changes by date, not tax year. Give a date, YYYY-MM-DD.`)
  } else {
    realDate('date', date)
    const found = versions.find(item => date >= item.validFrom && date <= item.validUntil)
    if (found) return found
  }
  throw new NoFiguresError(`No checked ${topic} figures for ${date}. This copy covers ${versions[0].validFrom} to ${versions.at(-1).validUntil}. A newer copy may cover it: https://github.com/Toolmoz/uk-tax-and-pay`)
}
// `parts` are the paths in the file that a sum reads, such as "incomeTax.regions.scotland".
// Proposed figures are for planning ahead. Once they are due to be in force, a copy that never confirmed them must not be used.
function describe(topic, data, parts, nation) {
  const inside = (path, part) => path === part || path.startsWith(part + '.')
  // An item marked valuesFinal is about the Welsh rates only: the figures beside it are final for everyone else.
  const pending = (data.provisional ?? []).filter(item => parts.some(part => inside(item.path, part) || inside(part, item.path)) && (!item.valuesFinal || nation === 'wales'))
  if (pending.length && todayInLondon() >= data.validFrom) throw new NoFiguresError(`${topic} ${data.label}: ${pending.map(item => item.what).join('; ')} was not final when this copy was published. Update to a newer copy: https://github.com/Toolmoz/uk-tax-and-pay`)
  // The pages cited by those parts, by the groups they sit in and by everything inside them.
  const cited = new Set()
  const cite = node => {
    if (!node || typeof node !== 'object') return
    node.sourceIds?.forEach(id => cited.add(id))
    Object.values(node).forEach(cite)
  }
  for (const part of parts) cite(part.split('.').reduce((node, key) => { node?.sourceIds?.forEach(id => cited.add(id)); return node?.[key] }, data))
  return {
    topic,
    label: data.label,
    validFrom: data.validFrom,
    validUntil: data.validUntil,
    checkedOn: data.reviewedOn,
    notFinal: pending.map(({ what, note, expected }) => ({ what, note, expected })),
    sources: data.sources.filter(({ id }) => cited.has(id)).map(({ label, url }) => ({ label, url }))
  }
}
function using(topic, date, parts, nation) {
  const data = choose(topic, date)
  return { data, figures: describe(topic, data, parts, nation) }
}

// The whole file in force on a date (or for a tax year, "2026-27"), as a copy you can change.
export function figuresFor(topic, date = todayInLondon()) {
  return structuredClone(choose(topic, date))
}

// ---- Bands ----
function byBand(bands, value, extra = 0) {
  const lines = []
  let from = 0
  for (const band of bands) {
    const to = Math.min(value, band.upTo ?? Infinity)
    if (to > from) {
      // Rounded so that 5% + 2% is exactly 7%.
      const rate = Math.round((band.rate + extra) * 100000) / 100000
      lines.push({ ...(band.name && { name: band.name }), from, to, rate, tax: (to - from) * rate })
    }
    from = band.upTo ?? Infinity
    if (value <= from) break
  }
  return lines
}
const tidy = lines => lines.map(line => ({ ...line, tax: penny(line.tax) }))

// ---- Stamp duty: SDLT, LBTT and LTT ----
export function stampDuty(input) {
  const { price, nation, buyer, nonResident, property, date, contractDate } = read(input, { price: REQUIRED, nation: REQUIRED, buyer: 'standard', nonResident: false, property: 'residential', date: todayInLondon(), contractDate: null })
  amount('price', price)
  oneOf('nation', nation, NATIONS)
  oneOf('buyer', buyer, ['standard', 'first-time', 'additional'])
  oneOf('property', property, ['residential', 'non-residential'])
  flag('nonResident', nonResident)
  realDate('date', date)
  if (contractDate !== null) {
    realDate('contractDate', contractDate)
    if (contractDate > date) throw new RangeError('"contractDate" cannot be after "date", the day the purchase completes.')
  }
  const tax = nation === 'scotland' ? 'lbtt' : nation === 'wales' ? 'ltt' : 'sdlt'
  const { data, figures } = using(tax, date, [property === 'residential' ? 'residential' : 'nonResidential', 'rounding', ...(contractDate ? ['transitional'] : [])])
  const notes = []
  // Some contracts made before a change keep the earlier rate.
  const rateFor = (part, value) => {
    const kept = contractDate && (data.transitional ?? []).find(rule => rule.component === part && contractDate <= rule.contractOnOrBefore)
    if (kept) notes.push(kept.note)
    return kept ? { ...value, ...kept.override } : value
  }
  let bands, extra = 0, supplement = 0
  if (property === 'non-residential') {
    if (buyer !== 'standard' || nonResident) throw new RangeError('"buyer" and "nonResident" apply to residential property only.')
    bands = data.nonResidential.bands
  } else if (tax === 'ltt') {
    if (buyer === 'first-time') throw new RangeError('Wales has no first-time buyer relief. Use "standard" or "additional".')
    const higher = buyer === 'additional' && price >= data.residential.higher.minPrice
    bands = higher ? rateFor('higher', data.residential.higher).bands : data.residential.main.bands
  } else {
    const { standard, firstTimeBuyer, additionalDwelling, nonResident: surcharge } = data.residential
    const relief = buyer === 'first-time' && price <= (firstTimeBuyer.maxPrice ?? Infinity)
    if (buyer === 'first-time' && !relief) notes.push(`First-time buyer relief ends at £${firstTimeBuyer.maxPrice.toLocaleString('en-GB')}, so the standard rates apply to the whole price.`)
    bands = relief ? firstTimeBuyer.bands : standard.bands
    if (buyer === 'additional' && price >= additionalDwelling.minPrice) {
      const rule = rateFor('additionalDwelling', additionalDwelling)
      if (tax === 'sdlt') extra += rule.surcharge
      else supplement = price * rule.rate
    }
    if (tax === 'sdlt' && nonResident && price >= surcharge.minPrice) extra += surcharge.surcharge
  }
  if (nonResident && tax !== 'sdlt') notes.push('Only SDLT (England and Northern Ireland) has a non-resident surcharge.')
  const lines = byBand(bands, price, extra), total = sum(lines, 'tax') + supplement
  return {
    tax: tax.toUpperCase(),
    total: data.rounding.rule === 'down-to-pound' ? Math.floor(total + 1e-6) : penny(total),
    bands: tidy(lines),
    additionalDwellingSupplement: penny(supplement),
    notes,
    figures
  }
}

// ---- Income Tax, National Insurance and student loans ----
// The Personal Allowance falls by £1 for every £2 over the limit, rounded up to a whole pound (Income Tax Act 2007 s35).
function personalAllowance({ personalAllowance: { amount: full }, allowanceReduction: { threshold, reductionPerPound } }, income) {
  return Math.max(0, Math.ceil(full - Math.max(0, income - threshold) * reductionPerPound - 1e-9))
}
// Loans in one pay period. With more than one plan, 9% is taken over the lowest threshold of the plans held.
// Payroll rounds each deduction down to a pound. Self Assessment works on the year, and each loan is rounded to the penny.
function loans({ plans, postgraduate }, chosen, pay, periods, label, selfAssessment = false) {
  const deduct = loan => {
    if (selfAssessment) return penny(Math.max(0, pay - loan.annualThreshold) * loan.rate)
    const threshold = Math.floor(loan.annualThreshold * 100 / periods + 1e-9) / 100
    return pay > threshold ? Math.floor((pay - threshold) * loan.rate + 1e-9) : 0
  }
  const held = chosen.filter(plan => plan !== 'postgraduate').map(plan => {
    if (!plans[plan]) throw new NoFiguresError(`There is no published ${label} threshold for ${plan}.`)
    return plans[plan]
  }).sort((a, b) => a.annualThreshold - b.annualThreshold)
  return { plan: held.length ? deduct(held[0]) : 0, postgraduate: chosen.includes('postgraduate') ? deduct(postgraduate) : 0 }
}
const loanPart = plan => plan === 'postgraduate' ? plan : 'plans.' + plan
const LOANS = ['plan1', 'plan2', 'plan4', 'plan5', 'postgraduate']
function loanList(name, value) {
  if (!Array.isArray(value)) throw new TypeError(`"${name}" must be a list, such as ["plan2"].`)
  value.forEach(plan => oneOf(name, plan, LOANS))
}

export function takeHomePay(input) {
  const { salary, nation, payPeriod, pensionPercent, pensionOn, salarySacrifice, studentLoans, date } = read(input, { salary: REQUIRED, nation: REQUIRED, payPeriod: 'monthly', pensionPercent: 0, pensionOn: 'qualifying-earnings', salarySacrifice: false, studentLoans: [], date: todayInLondon() })
  amount('salary', salary)
  oneOf('nation', nation, NATIONS)
  oneOf('payPeriod', payPeriod, Object.keys(PERIODS))
  amount('pensionPercent', pensionPercent, 100)
  oneOf('pensionOn', pensionOn, ['qualifying-earnings', 'salary'])
  flag('salarySacrifice', salarySacrifice)
  loanList('studentLoans', studentLoans)
  const region = nation === 'scotland' ? 'scotland' : 'england-wales-ni', periods = PERIODS[payPeriod]
  const parts = ['incomeTax.personalAllowance', 'incomeTax.allowanceReduction', 'incomeTax.regions.' + region, 'nationalInsurance', ...(pensionPercent ? ['pension'] : []), ...studentLoans.map(plan => 'studentLoan.' + loanPart(plan))]
  const { data, figures } = using('income-tax-and-ni', date, parts, nation)
  const { qualifyingEarningsLower: lower, qualifyingEarningsUpper: upper } = data.pension.automaticEnrolment
  const pension = (pensionOn === 'salary' ? salary : Math.max(0, Math.min(salary, upper) - lower)) * pensionPercent / 100
  const allowance = personalAllowance(data.incomeTax, salary - pension), taxable = Math.max(0, salary - pension - allowance)
  const bands = byBand(data.incomeTax.regions[region].bands, taxable), incomeTax = sum(bands, 'tax')
  const pay = (salarySacrifice ? salary - pension : salary) / periods
  const { rates, thresholds: { [payPeriod]: { primary, upperEarnings } } } = data.nationalInsurance
  // HMRC works to the nearest penny and drops an exact half penny (CWG2).
  const ni = Math.ceil((Math.max(0, Math.min(pay, upperEarnings) - primary) * rates.main + Math.max(0, pay - upperEarnings) * rates.upper) * 100 - 0.5 - 1e-9) / 100
  const owed = loans(data.studentLoan, studentLoans, pay, periods, data.label)
  const takeHome = salary - pension - incomeTax - (ni + owed.plan + owed.postgraduate) * periods
  return {
    salary,
    pension: penny(pension),
    personalAllowance: allowance,
    taxableIncome: penny(taxable),
    incomeTax: penny(incomeTax),
    incomeTaxBands: tidy(bands),
    nationalInsurance: penny(ni * periods),
    studentLoan: penny(owed.plan * periods),
    postgraduateLoan: penny(owed.postgraduate * periods),
    takeHome: penny(takeHome),
    takeHomePerPeriod: penny(takeHome / periods),
    figures
  }
}

// "annual" gives the Self Assessment amount.
export function studentLoan(input) {
  const { income, plans, payPeriod, date } = read(input, { income: REQUIRED, plans: REQUIRED, payPeriod: 'monthly', date: todayInLondon() })
  amount('income', income)
  loanList('plans', plans)
  if (!plans.length) throw new RangeError('"plans" needs at least one plan.')
  oneOf('payPeriod', payPeriod, Object.keys(PERIODS))
  const { data, figures } = using('student-loans', date, [...plans.map(loanPart), 'payroll'])
  const periods = PERIODS[payPeriod], owed = loans(data, plans, income / periods, periods, data.label, payPeriod === 'annual')
  return { perPeriod: penny(owed.plan + owed.postgraduate), perYear: penny((owed.plan + owed.postgraduate) * periods), studentLoan: penny(owed.plan * periods), postgraduateLoan: penny(owed.postgraduate * periods), figures }
}

// ---- Dividends ----
const overlap = (from, to, low, high) => Math.max(0, Math.min(to, high) - Math.max(from, low))
export function dividendTax(input) {
  const { dividends, otherIncome: other, date } = read(input, { dividends: REQUIRED, otherIncome: 0, date: todayInLondon() })
  amount('dividends', dividends)
  amount('otherIncome', other)
  const { data, figures } = using('dividend-tax', date, ['incomeTax', 'dividends', 'rules'])
  const { basicRateLimit: basic, higherRateLimit: higher, rates } = data.incomeTax.bands, { allowance: nilRate, rates: dividendRates } = data.dividends
  const allowance = personalAllowance(data.incomeTax, other + dividends), usable = Math.min(allowance, other + dividends)
  const edges = [['basic', 0, basic], ['higher', basic, higher], ['additional', higher, Infinity]]
  // `split` is the part of the Personal Allowance set against dividends; the rest comes off other income.
  const taxFor = split => {
    const start = other - (usable - split), end = start + dividends - split, from = start + Math.min(nilRate, dividends - split)
    const onOther = edges.reduce((total, [band, low, high]) => total + overlap(0, start, low, high) * rates[band], 0)
    const onDividends = edges.reduce((total, [band, low, high]) => total + overlap(from, end, low, high) * dividendRates[band], 0)
    return { split, onOther, onDividends, total: onOther + onDividends }
  }
  const low = Math.max(0, usable - other), high = Math.min(usable, dividends)
  // Up to 2026/27 the allowance goes wherever it saves most (ITA 2007 s25). The tax is a straight line between band edges, so
  // only those need trying. From 2027/28 it comes off other income first.
  const splits = data.rules.personalAllowanceAllocation === 'other-income-first' ? [low]
    : [low, high, ...[basic, basic - nilRate, higher, higher - nilRate].map(edge => edge - other + usable), dividends - nilRate].map(split => Math.min(high, Math.max(low, split))).sort((a, b) => a - b)
  const best = splits.map(taxFor).reduce((a, b) => b.total < a.total - 1e-9 ? b : a)
  return { dividendTax: penny(best.onDividends), otherIncomeTax: penny(best.onOther), total: penny(best.total), personalAllowance: allowance, personalAllowanceOnDividends: penny(best.split), figures }
}

// ---- Capital Gains Tax ----
export function capitalGainsTax(input) {
  const { gains, reliefGains, taxableIncome, date } = read(input, { gains: REQUIRED, reliefGains: 0, taxableIncome: 0, date: todayInLondon() })
  amount('gains', gains)
  amount('reliefGains', reliefGains)
  amount('taxableIncome', taxableIncome)
  const { data, figures } = using('capital-gains-tax', date, ['annualExemptAmount', 'rates', 'basicRateBand', 'rules', ...(reliefGains ? ['businessAssetDisposalRelief'] : [])])
  const relief = data.businessAssetDisposalRelief, exempt = data.annualExemptAmount.individual
  if (reliefGains > relief.lifetimeLimit) throw new RangeError(`"reliefGains" is over the £${relief.lifetimeLimit.toLocaleString('en-GB')} lifetime limit. Put the rest in "gains".`)
  // Relief gains use up the basic rate band first.
  const bandLeft = Math.max(0, data.basicRateBand.amount - taxableIncome), inBand = Math.min(gains, Math.max(0, bandLeft - reliefGains))
  const parts = [{ rate: data.rates.higher, gains: gains - inBand }, { rate: data.rates.basic, gains: inBand }, { rate: relief.rate, gains: reliefGains }].sort((a, b) => b.rate - a.rate)
  // The exempt amount goes against the gains taxed at the highest rates.
  let left = Math.min(exempt, gains + reliefGains), taxable = 0, total = 0
  for (const part of parts) {
    const used = Math.min(left, part.gains)
    left -= used
    taxable += part.gains - used
    total += (part.gains - used) * part.rate
  }
  return { total: penny(total), taxableGains: penny(taxable), exemptAmountUsed: penny(Math.min(exempt, gains + reliefGains)), figures }
}

// ---- High Income Child Benefit Charge ----
export function childBenefitCharge(input) {
  const { adjustedNetIncome, children, weeks, date } = read(input, { adjustedNetIncome: REQUIRED, children: 1, weeks: 52, date: todayInLondon() })
  amount('adjustedNetIncome', adjustedNetIncome)
  whole('children', children, 1, 20)
  whole('weeks', weeks, 0, 53)
  const { data, figures } = using('child-benefit-charge', date, ['charge', 'childBenefit', 'rounding'])
  const { threshold, stepAmount } = data.charge, { eldestOrOnly, additional } = data.childBenefit.weeklyRates
  // The percentage, the benefit and the charge are each rounded down (ITEPA 2003 s681C).
  const childBenefit = Math.floor((eldestOrOnly + (children - 1) * additional) * weeks + 1e-9)
  const percentage = Math.min(100, Math.floor(Math.max(0, adjustedNetIncome - threshold) / stepAmount + 1e-9))
  const charge = Math.floor(childBenefit * percentage / 100 + 1e-9)
  return { charge, percentage, childBenefit, left: childBenefit - charge, figures }
}

// ---- Self-employed National Insurance ----
export function selfEmployedNationalInsurance(input) {
  const { profits, voluntaryClass2, date } = read(input, { profits: REQUIRED, voluntaryClass2: false, date: todayInLondon() })
  amount('profits', profits)
  flag('voluntaryClass2', voluntaryClass2)
  const { data: { class2, class4 }, figures } = using('self-employed-ni', date, ['class2', 'class4'])
  const main = Math.max(0, Math.min(profits, class4.upperProfitsLimit) - class4.lowerProfitsLimit) * class4.mainRate
  const upper = Math.max(0, profits - class4.upperProfitsLimit) * class4.upperRate
  // From the Small Profits Threshold up, Class 2 is treated as paid.
  const treatedAsPaid = profits >= class2.smallProfitsThreshold, voluntary = voluntaryClass2 && !treatedAsPaid ? class2.weeklyRate * 52 : 0
  return { total: penny(main + upper + voluntary), class4: penny(main + upper), class2: penny(voluntary), class2TreatedAsPaid: treatedAsPaid, figures }
}

// ---- Minimum wage ----
export function minimumWage(input) {
  const { age, apprentice, date } = read(input, { age: REQUIRED, apprentice: 'no', date: todayInLondon() })
  whole('age', age, 16, 120)
  oneOf('apprentice', apprentice, ['no', 'first-year', 'later-year'])
  const { data, figures } = using('minimum-wage', date, ['hourly'])
  // Apprentices under 19, or in their first year, get the apprentice rate. Others get the rate for their age.
  const band = apprentice === 'first-year' || (apprentice === 'later-year' && age < 19) ? 'apprentice' : age >= 21 ? 'adult' : age >= 18 ? 'age18to20' : 'under18'
  return { hourly: data.hourly[band], band, figures }
}

// ---- Redundancy ----
export function redundancyPay(input) {
  const { age, years, weeklyPay, nation, date } = read(input, { age: REQUIRED, years: REQUIRED, weeklyPay: REQUIRED, nation: REQUIRED, date: todayInLondon() })
  whole('age', age, 15, 120)
  whole('years', years, 0, 100)
  if (years > age - 14) throw new RangeError('"years" is more than someone of that age could have worked.')
  amount('weeklyPay', weeklyPay)
  oneOf('nation', nation, NATIONS)
  const { data: { rules, notice, weeklyPayLimit }, figures } = using('redundancy', date, ['rules', 'weeklyPayLimit', 'notice'])
  // Counts back from the last day, one full year at a time: a year earns the higher weight only if they were that age for all of it.
  let weeks = 0
  for (let back = 1; back <= Math.min(years, rules.maximumYears); back++) weeks += age - back >= 41 ? rules.weeks41andOver : age - back >= 22 ? rules.weeks22to40 : rules.weeksUnder22
  if (years < rules.minimumYears) weeks = 0
  const limit = weeklyPayLimit[nation === 'northern-ireland' ? 'northern-ireland' : 'great-britain'], week = Math.min(weeklyPay, limit)
  return { total: penny(weeks * week), weeks, weeklyPayUsed: week, weeklyPayLimit: limit, noticeWeeks: years >= notice.weekPerYearFrom ? Math.min(years, notice.maximumWeeks) : 1, figures }
}

// ---- Maternity pay ----
export function maternityPay(input) {
  const { dueDate, startDate, weeklyEarnings } = read(input, { dueDate: REQUIRED, startDate: REQUIRED, weeklyEarnings: REQUIRED })
  realDate('dueDate', dueDate)
  realDate('startDate', startDate)
  amount('weeklyEarnings', weeklyEarnings)
  const dueWeek = addDays(dueDate, -weekday(dueDate)), qualifyingWeek = addDays(dueWeek, -105), qualifyingWeekEnd = addDays(qualifyingWeek, 6), earliestStart = addDays(dueWeek, -77)
  if (startDate < earliestStart) throw new RangeError(`"startDate" is too early: maternity leave usually starts no sooner than ${earliestStart}.`)
  if (startDate > addDays(dueDate, 28)) throw new RangeError('"startDate" is more than four weeks after the due date.')
  const tested = using('statutory-pay', qualifyingWeekEnd, ['earningsThreshold']), versions = topics['statutory-pay']
  const entitled = weeklyEarnings >= tested.data.earningsThreshold.weekly
  // A new rate applies to pay weeks that start on or after the first Sunday in April; a week is never split.
  const lastYear = versions.at(-1).validUntil.slice(0, 4), april = lastYear + '-04-01', ratesEnd = addDays(april, (7 - weekday(april)) % 7)
  const rateOn = day => day >= ratesEnd ? null : versions.findLast(item => day >= item.familyPay.maternityFrom) ?? null
  if (!rateOn(startDate)) throw new NoFiguresError(`No checked maternity pay rate for pay that starts on ${startDate}.`)
  // 90% of average weekly earnings, with any part of a penny rounded up.
  const share = Math.ceil(Math.round(weeklyEarnings * versions[0].familyPay.earningsShare * 1e6) / 1e4 - 1e-6) / 100
  const weeks = [], paidFrom = new Set()
  for (let week = 1; entitled && week <= 39; week++) {
    const from = addDays(startDate, (week - 1) * 7), data = rateOn(from)
    if (week > 6 && data) paidFrom.add(data)
    weeks.push({ week, from, amount: week <= 6 ? share : data ? Math.min(data.familyPay.standardWeeklyRate, share) : null })
  }
  const known = weeks.filter(week => week.amount !== null)
  const figures = [...new Set([tested.data, ...paidFrom])].map(data => {
    const parts = [...(data === tested.data ? ['earningsThreshold'] : []), ...(paidFrom.has(data) ? ['familyPay'] : [])]
    return describe('statutory-pay', data, parts)
  })
  return {
    total: penny(sum(known, 'amount')),
    entitled,
    weeks,
    weeksWithoutRate: weeks.length - known.length,
    earningsThreshold: tested.data.earningsThreshold.weekly,
    qualifyingWeek,
    jobStartedBy: addDays(qualifyingWeek, -169),
    earliestStart,
    figures
  }
}

// ---- Bank holidays and working days ----
// The lists run years ahead, but a one-off holiday can be added to them. Once they are due to be checked again, this copy answers
// only for dates up to that day.
function holidays(nation, dates) {
  oneOf('nation', nation, NATIONS)
  const data = topics['bank-holidays'].at(-1), { from } = data.coverage, overdue = todayInLondon() > data.validUntil, until = overdue ? data.validUntil : data.coverage.until
  const list = nation === 'england' || nation === 'wales' ? 'england-and-wales' : nation
  const outside = (what, date) => new NoFiguresError(`${what} is outside the bank holidays this copy covers, ${from} to ${until}.${overdue && date > until ? ' They were due to be checked again after that. Update to a newer copy: https://github.com/Toolmoz/uk-tax-and-pay' : ''}`)
  for (const [name, date] of Object.entries(dates)) {
    realDate(name, date)
    if (date < from || date > until) throw outside(`"${name}" (${date})`, date)
  }
  const days = data.nations[list].holidays
  return { from, until, outside, list: days, days: new Set(days.map(([date]) => date)), figures: describe('bank-holidays', data, ['nations.' + list]) }
}
const isWorking = (date, days) => weekday(date) % 6 !== 0 && !days.has(date)

export function bankHolidays(input) {
  const { nation, year } = read(input, { nation: REQUIRED, year: Number(todayInLondon().slice(0, 4)) })
  whole('year', year, 1000, 9999)
  const { list, figures } = holidays(nation, { year: year + '-12-31' })
  return { days: list.filter(([date]) => date.startsWith(year + '-')).map(([date, name, note]) => ({ date, name, substitute: note === 'substitute' })), figures }
}

// Monday to Friday, less bank holidays. Both dates are counted unless countStart is false.
export function workingDays(input) {
  const { from, to, nation, countStart } = read(input, { from: REQUIRED, to: REQUIRED, nation: REQUIRED, countStart: true })
  flag('countStart', countStart)
  const { days, figures } = holidays(nation, { from, to })
  if (from > to) throw new RangeError('"from" must not be after "to".')
  let count = 0
  for (let date = countStart ? from : addDays(from, 1); date <= to; date = addDays(date, 1)) if (isWorking(date, days)) count++
  return { days: count, figures }
}

// The date a number of working days after `from`, or before it when `days` is negative. `from` itself is never counted.
export function addWorkingDays(input) {
  const { from, days: count, nation } = read(input, { from: REQUIRED, days: REQUIRED, nation: REQUIRED })
  whole('days', count, -2500, 2500)
  const { from: first, until, outside, days, figures } = holidays(nation, { from })
  let date = from
  for (let left = Math.abs(count); left;) {
    date = addDays(date, Math.sign(count))
    if (date < first || date > until) throw outside('The answer', date)
    if (isWorking(date, days)) left--
  }
  return { date, figures }
}
