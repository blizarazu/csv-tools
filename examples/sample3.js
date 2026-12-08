const fs = require('node:fs');
const path = require('node:path');
const csv = require('..');

const file = path.join(__dirname, 'data.csv');

fs.readFile(file, 'utf8', function (err, text) {
  if (err) throw err;

  const json = csv.toJSON(text);
  console.log(JSON.stringify(json, null, 2));
});
