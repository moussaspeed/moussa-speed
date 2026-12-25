/* بيوجّه require('pg') لنسخة الاختبار */
'use strict';
const Module = require('node:module');
const path = require('node:path');
const original = Module._resolveFilename;
Module._resolveFilename = function (request, ...rest) {
  if (request === 'pg') return path.join(__dirname, 'pg-fake.js');
  return original.call(this, request, ...rest);
};
