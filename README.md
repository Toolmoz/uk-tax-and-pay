[![Toolmoz: UK Tax and Pay](https://raw.githubusercontent.com/Toolmoz/uk-tax-and-pay/main/docs/banner.svg)](https://toolmoz.com/money/)

# UK Tax and Pay

[![Tests](https://github.com/Toolmoz/uk-tax-and-pay/actions/workflows/test.yml/badge.svg)](https://github.com/Toolmoz/uk-tax-and-pay/actions/workflows/test.yml) [![MIT licence](https://img.shields.io/badge/license-MIT-2852c8)](LICENSE) ![No dependencies](https://img.shields.io/badge/dependencies-none-166353)

UK tax, pay and bank holiday figures as plain JSON. Every file says which dates it covers, when it was last checked and which official pages it came from. JavaScript functions and a command line tool do the sums.

**[Browse the figures](data)** · [Download ZIP](https://github.com/Toolmoz/uk-tax-and-pay/archive/refs/heads/main.zip) · [Try the calculators on Toolmoz](https://toolmoz.com/money/) · [Report a problem](https://github.com/Toolmoz/uk-tax-and-pay/issues)

## Quick start

With Node 22 or newer:

```sh
npm install uk-tax-and-pay
```

```js
import { stampDuty, takeHomePay } from 'uk-tax-and-pay'

const duty = stampDuty({ price: 295000, nation: 'england', date: '2026-12-28' })
duty.total              // 4750
duty.figures.checkedOn  // '2026-10-17'
duty.figures.sources    // [{ label: 'GOV.UK: Stamp Duty Land Tax', url: 'https://www.gov.uk/stamp-duty-land-tax' }, ...]

takeHomePay({ salary: 35000, nation: 'scotland', studentLoans: ['plan4'], date: '2026-27' }).takeHome  // 28597.05
```

Or use it from a terminal without installing it. `npx uk-tax-and-pay` lists an example of every command. In a downloaded ZIP, type `node cli.mjs` instead.

```sh
npx uk-tax-and-pay stamp-duty --price 300000 --nation wales --buyer additional
npx uk-tax-and-pay working-days --from 2026-01-01 --to 2026-12-31 --nation scotland
```

## Functions

| Function | What it works out |
| --- | --- |
| `stampDuty` | SDLT, LBTT and LTT: first-time buyers, additional homes, non-UK residents, non-residential property and contracts that keep an earlier rate |
| `takeHomePay` | Income Tax (with Scottish bands), employee National Insurance, pension and student loans |
| `studentLoan` | Repayments through payroll or Self Assessment, with more than one plan |
| `dividendTax` | Dividend tax, with the Personal Allowance used where the law puts it |
| `capitalGainsTax` | Capital Gains Tax, with Business Asset Disposal Relief |
| `childBenefitCharge` | High Income Child Benefit Charge |
| `selfEmployedNationalInsurance` | Class 4, and voluntary Class 2 |
| `minimumWage` | The hourly rate for an age, apprenticeship and date |
| `redundancyPay` | Statutory redundancy pay and minimum notice |
| `maternityPay` | Statutory Maternity Pay for each of the 39 weeks |
| `workingDays`, `addWorkingDays`, `bankHolidays` | Working days in each nation, 2021 to 2029 |
| `figuresFor` | The whole data file for a topic on a date |

[uk.d.ts](uk.d.ts) lists every option and result. `nation` is always `england`, `scotland`, `wales` or `northern-ireland`. `date` is a day such as `2026-12-28`, and today in London if you leave it out. `takeHomePay`, `studentLoan`, `dividendTax`, `capitalGainsTax`, `childBenefitCharge` and `selfEmployedNationalInsurance` also take a tax year such as `2026-27`. Amounts are pounds, rounded to the penny.

## Use the figures from any language

[data/index.json](data/index.json) lists every file with its dates. This is standard-rate stamp duty for England in Python:

```python
import json
from pathlib import Path

rates = json.loads(Path("data/sdlt/2025-04-01.json").read_text(encoding="utf-8"))

def sdlt(price):
    tax, lower = 0, 0
    for band in rates["residential"]["standard"]["bands"]:
        upper = band["upTo"] or price
        tax += max(0, min(price, upper) - lower) * band["rate"]
        lower = upper
    return int(tax)

print(sdlt(295_000))  # 4750
```

A web page can fetch the same file from `https://cdn.jsdelivr.net/npm/uk-tax-and-pay@1.0.2/data/sdlt/2025-04-01.json`.

Payments on account, the pension annual allowance, VAT registration limits, sick pay and paternity pay have data files but no function.

## When figures run out

Old rates are an easy way to get a wrong answer without noticing, so nothing here falls back to one.

- A date outside the files throws `NoFiguresError`.
- Figures for next year may still be proposals. Answers that use one name it in `figures.notFinal`. From the day they are due to start, a copy that never confirmed them throws the same error.
- Stamp duty, VAT and bank holidays have no end date in law. Their `validUntil` is the day they are due to be checked again. The bank holiday lists run to 2029, but after that day the working day functions answer only for dates up to it.
- `figuresFor` and the JSON files do not refuse anything that is proposed. Read the file's `provisional` list, which names each figure that was not final.

Run `npx uk-tax-and-pay check` in your own CI. It exits with 1 when any topic no longer covers today, and you can then move to a newer version.

## What it leaves out

These are estimates, not tax, legal or financial advice. Take-home pay assumes a standard tax code, National Insurance category A and level pay through the year. Pension contributions come off before Income Tax, so it does not cover relief at source. `dividendTax` taxes other income at the rates for England, Wales and Northern Ireland. Stamp duty covers freehold purchases, not rent on a new lease or multiple dwellings.

## Tests and contributions

In a clone of the repository, run `node --test test.mjs`. The tests use worked examples published by GOV.UK, HMRC, Revenue Scotland and the Welsh Revenue Authority. Before each release the answers are also compared with the calculators on [Toolmoz](https://toolmoz.com/accuracy/), using thousands of random inputs.

If a figure looks wrong, open an issue with the inputs, the answer you expected and a link to the official page. Please leave out personal details.

## Licence

The code is under the [MIT licence](LICENSE). The figures contain public sector information licensed under the [Open Government Licence v3.0](https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/), and each file lists its sources. Built by [Toolmoz](https://toolmoz.com/) · [All projects](https://github.com/Toolmoz).
