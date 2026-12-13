// @ts-check
/** News templates. {n} is the company name. */

/** @type {Record<string, {up:string[], down:string[]}>} */
export const HEADLINES = {
  tech: {
    up: ['{n} unveils a hit new chip', '{n} lands a huge cloud deal', 'Analysts upgrade {n} to buy', '{n} app tops the download charts'],
    down: ['{n} delays its flagship launch', 'Big outage hits {n} customers', '{n} loses a key client', 'Data leak at {n}'],
  },
  energy: {
    up: ['{n} signs a giant supply deal', 'Power prices jump; {n} rallies', '{n} finds a new field', '{n} wins a city grid contract'],
    down: ['Fire shuts a {n} plant', '{n} cuts its outlook', 'Power prices slide; {n} drops', '{n} hit with a safety fine'],
  },
  retail: {
    up: ['{n} sales smash forecasts', '{n} opens 200 new stores', 'Holiday rush lifts {n}', '{n} viral product sells out'],
    down: ['{n} recalls a top product', 'Shoppers skip {n} this season', '{n} warns on profits', 'Strike hits {n} warehouses'],
  },
  pharma: {
    up: ['{n} trial hits its main goal', 'Regulator approves {n} drug', '{n} signs a big licensing deal', 'Early data from {n} impresses'],
    down: ['{n} trial misses its goal', 'Regulator rejects {n} drug', 'Side-effect scare at {n}', '{n} patent challenge loses in court'],
  },
  finance: {
    up: ['{n} profits beat on loan growth', '{n} raises its dividend', '{n} wins approval for a merger', 'Analysts upgrade {n}'],
    down: ['{n} sets aside cash for bad loans', '{n} faces a fraud probe', '{n} cuts its dividend', 'Trading loss at {n}'],
  },
  penny: {
    up: ['{n} soars on a buyout rumor', 'Forum traders pile into {n}', '{n} lands a surprise contract', '{n} short squeeze! Shares rip', '{n} CEO teases "huge news"'],
    down: ['{n} sells a flood of new shares', '{n} auditor quits', '{n} CEO under investigation', '{n} pump fades; bag holders panic', '{n} misses a loan payment'],
  },
  coin: {
    up: ['Big exchange lists Blip Coin', 'Influencers pile into Blip Coin', 'Payment app adds Blip Coin'],
    down: ['Blip Coin wallet hack rumor', 'Exchange halts Blip Coin withdrawals', 'Regulators eye Blip Coin'],
  },
};

export const MACRO = {
  up: ['Jobs report beats forecasts', 'Central bank signals rate cuts', 'Inflation cools more than expected', 'Consumer confidence hits a high'],
  down: ['Inflation runs hot', 'Central bank hikes rates by surprise', 'Factory output slumps', 'Bond yields spike'],
};

export const EARN_TEXT = {
  beat: '{n} beats earnings estimates',
  miss: '{n} misses earnings estimates',
  flat: '{n} earnings come in as expected',
};
