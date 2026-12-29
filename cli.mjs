#!/usr/bin/env node
// Runs any function in uk.mjs from a terminal and prints JSON. `check` says whether the figures cover today.
import { topics } from './data/index.mjs'
import * as uk from './uk.mjs'

const COMMANDS = {
  'stamp-duty': [uk.stampDuty, '--price 300000 --nation england --buyer first-time'],
  'take-home-pay': [uk.takeHomePay, '--salary 35000 --nation scotland --student-loans plan4,postgraduate'],
  'student-loan': [uk.studentLoan, '--income 33000 --plans plan1'],
  'dividend-tax': [uk.dividendTax, '--dividends 3000 --other-income 29570'],
  'capital-gains-tax': [uk.capitalGainsTax, '--gains 12600 --taxable-income 20000'],
  'child-benefit-charge': [uk.childBenefitCharge, '--adjusted-net-income 64000 --children 2'],
  'self-employed-national-insurance': [uk.selfEmployedNationalInsurance, '--profits 30000'],
  'minimum-wage': [uk.minimumWage, '--age 20'],
  'redundancy-pay': [uk.redundancyPay, '--age 42 --years 12 --weekly-pay 600 --nation wales'],
  'maternity-pay': [uk.maternityPay, '--due-date 2026-06-15 --start-date 2026-06-01 --weekly-earnings 600'],
  'bank-holidays': [uk.bankHolidays, '--nation northern-ireland --year 2026'],
  'working-days': [uk.workingDays, '--from 2026-01-01 --to 2026-12-31 --nation england'],
  'add-working-days': [uk.addWorkingDays, '--from 2026-12-24 --days 10 --nation scotland']
}
const LISTS = ['studentLoans', 'plans']

function options(args) {
  const found = {}
  while (args.length) {
    const flag = args.shift()
    if (!flag.startsWith('--')) throw new TypeError(`Expected an option such as --date, not "${flag}".`)
    const name = flag.slice(2).replace(/-([a-z])/g, (_, letter) => letter.toUpperCase())
    const value = args.length && !args[0].startsWith('--') ? args.shift() : 'true'
    found[name] = LISTS.includes(name) ? value.split(',') : /^(true|false)$/.test(value) ? value === 'true' : /^-?\d+(\.\d+)?$/.test(value) ? Number(value) : value
  }
  return found
}

function check() {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/London', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date())
  let failed = false
  for (const [topic, versions] of Object.entries(topics)) {
    const current = versions.find(item => today >= item.validFrom && today <= item.validUntil)
    const problem = !current ? 'EXPIRED' : current.provisional ? 'NOT CONFIRMED' : ''
    failed ||= Boolean(problem)
    console.log(`${(problem || 'ok').padEnd(14)}${topic.padEnd(26)}until ${versions.at(-1).validUntil}`)
  }
  return failed ? 1 : 0
}

const [command, ...args] = process.argv.slice(2)
if (command === 'check') process.exitCode = check()
else if (!COMMANDS[command]) {
  console.log('Usage (in a downloaded copy, start with node cli.mjs):\n  npx uk-tax-and-pay check\n' + Object.entries(COMMANDS).map(([name, [, example]]) => `  npx uk-tax-and-pay ${name} ${example}`).join('\n'))
  process.exitCode = command && command !== '--help' ? 1 : 0
} else {
  try {
    console.log(JSON.stringify(COMMANDS[command][0](options(args)), null, 2))
  } catch (error) {
    console.error(error.message)
    process.exitCode = 1
  }
}
