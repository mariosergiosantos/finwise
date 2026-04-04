const pdfParse = require('pdf-parse');
console.log('pdfParse.PDFParse type:', typeof pdfParse.PDFParse);
const fs = require('fs');
// Try to see if it's the default export if we use import
const pdfDefault = require('pdf-parse/lib/pdf-parse.js');
console.log('pdf-parse/lib/pdf-parse.js type:', typeof pdfDefault);
