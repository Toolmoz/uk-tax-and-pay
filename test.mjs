import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync } from 'node:fs'
import { spawnSync } from 'node:child_process'
import { topics } from './data/index.mjs'
import * as uk from './uk.mjs'

const throwsNoFigures = run => assert.throws(run, uk.NoFiguresError)

test('stamp duty: examples published by HMRC, Revenue Scotland and the Welsh Revenue Authority', () => {
  const total = (price, nation, date, more = {}) => uk.stampDuty({ price, nation, date, ...more }).total
  assert.equal(total(295000, 'england', '2025-04-30'), 4750)
  assert.equal(total(500000, 'england', '2025-04-30', { buyer: 'first-time' }), 10000)
  assert.equal(total(275000, 'northern-ireland', '2025-04-30', { property: 'non-residential' }), 3250)
  assert.equal(total(300000, 'england', '2025-04-01', { buyer: 'additional' }), 20000)
  assert.equal(total(700000, 'england', '2025-04-01', { nonResident: true }), 39000)
  assert.equal(total(235000, 'scotland', '2025-06-01'), 1800)
  assert.equal(total(875000, 'scotland', '2025-06-01'), 63350)
  assert.equal(total(465000, 'scotland', '2025-06-01', { property: 'non-residential' }), 11750)
  assert.equal(total(350000, 'wales', '2025-06-01'), 7500)
  assert.equal(total(260000, 'wales', '2025-06-01', { buyer: 'additional' }), 15950)
  assert.equal(total(260000, 'wales', '2024-06-01', { buyer: 'additional' }), 13350)
})

test('stamp duty: the rates follow the completion date, and some earlier contracts keep the old rate', () => {
  const additional = (date, contractDate = null) => uk.stampDuty({ price: 300000, nation: 'england', buyer: 'additional', date, contractDate })
  assert.equal(additional('2024-10-30').total, 11500)
  assert.equal(additional('2024-10-31').total, 17500)
  assert.equal(additional('2024-11-15', '2024-10-30').total, 11500)
  assert.match(additional('2024-11-15', '2024-10-30').notes[0], /3% additional rate/)
  assert.equal(additional('2024-11-15', '2024-10-31').total, 17500)
  assert.equal(uk.stampDuty({ price: 250000, nation: 'england', date: '2025-03-31' }).total, 0)
  assert.equal(uk.stampDuty({ price: 250000, nation: 'england', date: '2025-04-01' }).total, 2500)
  // 5% of £375,001 is £18,750.05, and HMRC rounds SDLT down to a pound.
  assert.equal(uk.stampDuty({ price: 625001, nation: 'england', buyer: 'first-time', date: '2025-03-31' }).total, 18750)
})

test('take-home pay: GOV.UK and HMRC examples', () => {
  const pay = (salary, more = {}) => uk.takeHomePay({ salary, nation: 'england', date: '2026-27', ...more })
  // £35,000 has £22,430 taxed at 20%.
  assert.equal(pay(35000, { date: '2025/26' }).incomeTax, 4486)
  // Category A: £1,000 a week pays £58.66, and £5,000 a month pays £267.50.
  assert.equal(pay(52000, { payPeriod: 'weekly' }).nationalInsurance, 3050.32)
  assert.equal(pay(60000).nationalInsurance, 3210)
  assert.equal(pay(33000, { studentLoans: ['plan1'] }).studentLoan, 45 * 12)
  const both = pay(30000, { studentLoans: ['plan2', 'postgraduate'] })
  assert.equal((both.studentLoan + both.postgraduateLoan) / 12, 49)
  // GOV.UK shows the Scottish higher rate starting at £43,662.
  assert.equal(pay(43662, { nation: 'scotland' }).incomeTaxBands.at(-1).name, 'Intermediate rate')
  assert.equal(pay(43663, { nation: 'scotland' }).incomeTaxBands.at(-1).name, 'Higher rate')
  assert.equal(pay(125140).personalAllowance, 0)
})

test('student loans, dividends and capital gains: GOV.UK and HMRC examples', () => {
  const loan = (income, plans, more = {}) => uk.studentLoan({ income, plans, date: '2026-27', ...more })
  assert.equal(loan(36000, ['plan4']).perPeriod, 16)
  assert.equal(loan(38400, ['plan1', 'plan2']).perPeriod, 86)
  assert.equal(loan(565 * 52, ['plan1'], { payPeriod: 'weekly' }).perPeriod, 4)
  assert.equal(loan(42000, ['plan1'], { payPeriod: 'annual' }).perYear, 1359)
  const year = loan(49880.76, ['plan4', 'plan2', 'postgraduate'], { payPeriod: 'annual', date: '2025-26' })
  assert.deepEqual([year.studentLoan, year.postgraduateLoan, year.perYear, year.perPeriod], [1926.97, 1732.85, 3659.82, 3659.82], 'each loan is rounded, then added')
  const dividends = uk.dividendTax({ dividends: 3000, otherIncome: 29570, date: '2026-27' })
  assert.deepEqual([dividends.dividendTax, dividends.otherIncomeTax], [268.75, 3400])
  assert.equal(uk.dividendTax({ dividends: 12570, date: '2026-27' }).total, 0)
  assert.equal(uk.capitalGainsTax({ gains: 12600, taxableIncome: 20000, date: '2026-27' }).total, 1728)
  assert.equal(uk.capitalGainsTax({ gains: 0, reliefGains: 100000, date: '2025-26' }).total, 13580)
  assert.throws(() => uk.capitalGainsTax({ gains: 0, reliefGains: 1000001, date: '2026-27' }), /lifetime limit/)
})

test('Child Benefit charge and self-employed National Insurance', () => {
  const charge = (adjustedNetIncome, more = {}) => uk.childBenefitCharge({ adjustedNetIncome, date: '2026-27', ...more })
  assert.deepEqual([charge(64000).childBenefit, charge(64000).percentage, charge(64000).charge], [1406, 20, 281])
  assert.deepEqual([60000, 60199.99, 60200, 79999, 80000, 150000].map(income => charge(income).percentage), [0, 0, 1, 99, 100, 100])
  const ni = (profits, voluntaryClass2 = false) => uk.selfEmployedNationalInsurance({ profits, voluntaryClass2, date: '2026-27' })
  assert.deepEqual([12570, 30000, 50270, 60000].map(profits => ni(profits).total), [0, 1045.8, 2262, 2456.6])
  assert.equal(ni(7104.99, true).class2, 189.8)
  assert.equal(ni(7105, true).class2TreatedAsPaid, true)
})

test('minimum wage, redundancy and maternity pay match the GOV.UK tables and calculators', () => {
  const wage = (age, date, apprentice = 'no') => uk.minimumWage({ age, date, apprentice }).hourly
  assert.deepEqual([wage(21, '2027-03-31'), wage(21, '2027-04-01'), wage(20, '2026-12-28'), wage(16, '2026-12-28')], [12.71, 13.21, 10.85, 8])
  assert.deepEqual([wage(25, '2026-12-28', 'first-year'), wage(25, '2026-12-28', 'later-year'), wage(18, '2026-12-28', 'later-year')], [8, 12.71, 8])
  const job = (age, years, more = {}) => uk.redundancyPay({ age, years, weeklyPay: 1000, nation: 'england', date: '2026-12-28', ...more })
  assert.deepEqual([[42, 12], [60, 30], [21, 3], [24, 5], [45, 10], [61, 20]].map(([age, years]) => job(age, years).weeks), [12.5, 29.5, 1.5, 3.5, 12, 30])
  assert.deepEqual([job(61, 20).total, job(61, 20, { nation: 'northern-ireland' }).total, job(30, 1).total, job(40, 13).noticeWeeks], [22530, 23490, 0, 12])
  assert.equal(job(50, 19, { weeklyPay: 321.77 }).total, 7561.6, '23.5 weeks is £7,561.595, and a half penny rounds up')
  const leave = uk.maternityPay({ dueDate: '2026-03-16', startDate: '2026-02-16', weeklyEarnings: 600 })
  assert.deepEqual([leave.qualifyingWeek, leave.jobStartedBy, leave.earliestStart], ['2025-11-30', '2025-06-14', '2025-12-28'])
  assert.deepEqual([5, 6, 7].map(week => leave.weeks[week].amount), [540, 187.18, 194.32])
  assert.equal(uk.maternityPay({ dueDate: '2027-04-12', startDate: '2027-03-15', weeklyEarnings: 128.99 }).total, 0)
})

test('maternity pay leaves out weeks with no published rate instead of guessing', t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-28T12:00:00Z') })
  const leave = uk.maternityPay({ dueDate: '2027-11-01', startDate: '2027-10-04', weeklyEarnings: 600 })
  assert.equal(leave.weeksWithoutRate, 13)
  assert.equal(leave.weeks.at(-1).amount, null)
  assert.equal(leave.total, 7262.2)
})

test('bank holidays and working days', t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-28T12:00:00Z') })
  const year = nation => uk.workingDays({ from: '2027-01-01', to: '2027-12-31', nation }).days
  assert.deepEqual(['england', 'wales', 'scotland', 'northern-ireland'].map(year), [253, 253, 252, 251])
  assert.equal(uk.workingDays({ from: '2026-12-24', to: '2026-12-29', nation: 'england' }).days, 2)
  assert.equal(uk.workingDays({ from: '2026-12-24', to: '2026-12-29', nation: 'england', countStart: false }).days, 1)
  assert.equal(uk.addWorkingDays({ from: '2026-12-24', days: 1, nation: 'england' }).date, '2026-12-29')
  assert.equal(uk.addWorkingDays({ from: '2026-12-29', days: -1, nation: 'england' }).date, '2026-12-24')
  assert.deepEqual(uk.bankHolidays({ nation: 'england', year: 2026 }).days.at(-1), { date: '2026-12-28', name: 'Boxing Day', substitute: true })
  throwsNoFigures(() => uk.workingDays({ from: '2029-12-01', to: '2030-01-10', nation: 'england' }))
  throwsNoFigures(() => uk.bankHolidays({ nation: 'england', year: 2031 }))
})

test('bank holidays due to be checked again answer only for dates up to that day', t => {
  const { validUntil } = topics['bank-holidays'].at(-1), after = new Date(Date.parse(validUntil) + 86400000).toISOString().slice(0, 10)
  const days = to => uk.workingDays({ from: '2026-12-24', to, nation: 'england' }).days
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse(validUntil + 'T12:00:00Z') })
  const before = days(after)
  assert.ok(before > 0)
  t.mock.timers.setTime(Date.parse(after + 'T12:00:00Z'))
  assert.throws(() => days(after), /due to be checked again/)
  assert.throws(() => uk.bankHolidays({ nation: 'england', year: 2020 }), error => error instanceof uk.NoFiguresError && !/newer copy/.test(error.message))
  assert.ok(days(validUntil) > 0)
  assert.equal(uk.addWorkingDays({ from: '2026-12-24', days: 1, nation: 'england' }).date, '2026-12-29')
  throwsNoFigures(() => uk.addWorkingDays({ from: validUntil, days: 1, nation: 'england' }))
  throwsNoFigures(() => uk.bankHolidays({ nation: 'england', year: Number(after.slice(0, 4)) }))
  assert.equal(uk.bankHolidays({ nation: 'england', year: 2025 }).days.length, 8)
})

test('a date with no checked figures is refused', () => {
  throwsNoFigures(() => uk.stampDuty({ price: 300000, nation: 'england', date: '2030-01-01' }))
  throwsNoFigures(() => uk.redundancyPay({ age: 40, years: 5, weeklyPay: 500, nation: 'england', date: '2027-04-06' }))
  throwsNoFigures(() => uk.takeHomePay({ salary: 30000, nation: 'england', date: '2019-20' }))
  throwsNoFigures(() => uk.studentLoan({ income: 30000, plans: ['plan5'], date: '2025-26' }))
})

test('proposed figures are named before their start date and refused after it if still unconfirmed', t => {
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2026-12-28T12:00:00Z') })
  const proposed = topics['income-tax-and-ni'].find(item => item.provisional?.some(({ path }) => path.endsWith('.scotland')))
  if (!proposed) return t.skip('no proposed Scottish bands in this copy')
  const pay = nation => uk.takeHomePay({ salary: 40000, nation, date: proposed.taxYear })
  assert.match(pay('scotland').figures.notFinal[0].what, /Scottish/)
  assert.match(pay('wales').figures.notFinal[0].what, /Welsh/)
  assert.deepEqual(pay('england').figures.notFinal, [])
  t.mock.timers.setTime(Date.parse(proposed.validFrom + 'T12:00:00Z'))
  throwsNoFigures(() => pay('scotland'))
  assert.equal(pay('england').figures.label, proposed.label)
})

test('the default date is today in London', t => {
  // 23:30 UTC on 31 March is already 1 April in London, the day the minimum wage changes.
  t.mock.timers.enable({ apis: ['Date'], now: Date.parse('2027-03-31T22:30:00Z') })
  assert.equal(uk.minimumWage({ age: 30 }).hourly, 12.71)
  t.mock.timers.setTime(Date.parse('2027-03-31T23:30:00Z'))
  assert.equal(uk.minimumWage({ age: 30 }).hourly, 13.21)
})

test('misspelt, missing and impossible input is refused', () => {
  assert.throws(() => uk.stampDuty({ price: 300000, nation: 'england', nonresident: true }), /Unknown option "nonresident"/)
  assert.throws(() => uk.stampDuty({ price: 300000 }), /"nation" is required/)
  assert.throws(() => uk.stampDuty({ price: '300000', nation: 'england' }), /"price" must be a number/)
  assert.throws(() => uk.stampDuty({ price: 300000, nation: 'wales', buyer: 'first-time', date: '2026-12-28' }), /no first-time buyer relief/)
  assert.throws(() => uk.stampDuty({ price: 300000, nation: 'england', date: '2026-02-30' }), /real date/)
  for (const salary of [NaN, -1, Infinity, null]) assert.throws(() => uk.takeHomePay({ salary, nation: 'england' }), RangeError)
  assert.throws(() => uk.studentLoan({ income: 30000, plans: 'plan1' }), /must be a list/)
  assert.throws(() => uk.figuresFor('sdlt', '2026-27'), /changes by date/)
})

test('an option set to undefined counts as left out', () => {
  const price = 300000, nation = 'england', date = '2026-12-28'
  assert.equal(uk.stampDuty({ price, nation, date, buyer: undefined, contractDate: undefined }).total, uk.stampDuty({ price, nation, date }).total)
  assert.throws(() => uk.stampDuty({ price, nation: undefined, date }), /"nation" is required/)
})

test('every answer names the official pages it used, and callers cannot change the figures', () => {
  const { figures } = uk.takeHomePay({ salary: 30000, nation: 'scotland', date: '2026-27' })
  assert.ok(figures.sources.some(({ label }) => /Scotland/.test(label)))
  assert.ok(!figures.sources.some(({ label }) => /loan|pension/i.test(label)))
  uk.figuresFor('sdlt', '2026-01-01').residential.standard.bands[0].upTo = 1
  assert.equal(uk.figuresFor('sdlt', '2026-01-01').residential.standard.bands[0].upTo, 125000)
})

test('each data file is listed, cites official pages only and follows on from the one before', () => {
  const index = JSON.parse(readFileSync(new URL('./data/index.json', import.meta.url), 'utf8'))
  assert.deepEqual(Object.keys(index), Object.keys(topics))
  for (const [topic, { files }] of Object.entries(index)) {
    assert.equal(files.length, topics[topic].length, topic)
    files.forEach(({ file, validFrom }, position) => {
      assert.ok(existsSync(new URL('./data/' + file, import.meta.url)), file)
      const data = topics[topic][position], before = topics[topic][position - 1]
      assert.equal(data.validFrom, validFrom, file)
      if (before) assert.equal(Date.parse(data.validFrom) - Date.parse(before.validUntil), 86400000, file)
      for (const { url } of data.sources) assert.match(new URL(url).hostname, /(^|\.)(gov\.uk|gov\.scot|gov\.wales|revenue\.scot)$/, file)
    })
  }
})

test('the command line tool runs every example it prints', () => {
  const run = (...args) => spawnSync(process.execPath, ['cli.mjs', ...args], { cwd: new URL('.', import.meta.url), encoding: 'utf8' })
  const examples = run('--help').stdout.match(/npx uk-tax-and-pay (?!check).+/g).map(line => line.split(' ').slice(2))
  assert.equal(examples.length, 13)
  for (const example of examples) {
    const dated = example.some(word => ['--date', '--from', '--due-date', '--year'].includes(word)) || example[0] === 'bank-holidays'
    const result = run(...example, ...(dated ? [] : ['--date', '2026-12-28']))
    assert.equal(result.status, 0, example.join(' ') + ': ' + result.stderr)
    assert.ok(JSON.parse(result.stdout).figures)
  }
  assert.equal(run('stamp-duty', '--price', '1', '--nation', 'france').status, 1)
  assert.equal(run('unknown').status, 1)
})
