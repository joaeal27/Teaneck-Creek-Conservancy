const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const babel = require('@babel/core');

const source = fs.readFileSync(path.join(__dirname, 'appLocalization.js'), 'utf8');
const { code } = babel.transformSync(source, {
  filename: 'appLocalization.js',
  plugins: ['@babel/plugin-transform-modules-commonjs'],
});
const localizationModule = { exports: {} };
new Function('module', 'exports', code)(
  localizationModule,
  localizationModule.exports,
);
const { translateAppText } = localizationModule.exports;

test('English is the unchanged default locale', () => {
  assert.equal(translateAppText('Settings'), 'Settings');
  assert.equal(translateAppText('Settings', 'en'), 'Settings');
});

test('Spanish translates static copy and preserves surrounding whitespace', () => {
  assert.equal(translateAppText('Settings', 'es'), 'Configuración');
  assert.equal(translateAppText('  Dark mode\n', 'es'), '  Modo oscuro\n');
});

test('Spanish translates interpolated map and accessibility labels', () => {
  assert.equal(
    translateAppText('Showing 3 of 4 pins', 'es'),
    'Mostrando 3 de 4 marcadores',
  );
  assert.equal(
    translateAppText('Date filter: Past week', 'es'),
    'Filtro de fecha: Última semana',
  );
  assert.equal(
    translateAppText('View details for Forest Ridge Trail', 'es'),
    'Ver detalles de Sendero de la cresta del bosque',
  );
});

test('Spanish translates confirmation prompts without changing user content', () => {
  assert.equal(
    translateAppText('Remove "Sample" from this device? This cannot be undone.', 'es'),
    '¿Eliminar "Sample" de este dispositivo? Esta acción no se puede deshacer.',
  );
  assert.equal(
    translateAppText('My custom trail name', 'es'),
    'My custom trail name',
  );
});
