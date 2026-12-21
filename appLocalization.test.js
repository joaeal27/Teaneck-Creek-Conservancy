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
const { APP_SUPPORTED_LANGUAGES, translateAppText } = localizationModule.exports;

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

test('Chinese and Korean are supported and translate the settings interface', () => {
  assert.deepEqual(APP_SUPPORTED_LANGUAGES, ['en', 'es', 'zh', 'ko']);
  assert.equal(translateAppText('Language', 'zh'), '语言');
  assert.equal(translateAppText('Dark mode', 'ko'), '다크 모드');
  assert.equal(translateAppText('Settings', 'zh'), '设置');
  assert.equal(translateAppText('Settings', 'ko'), '설정');
});

test('Chinese and Korean translate dynamic map text and preserve unknown text', () => {
  assert.equal(
    translateAppText('Showing 2 of 5 pins', 'zh'),
    '正在显示 2/5 个标记',
  );
  assert.equal(
    translateAppText('Showing 2 of 5 pins', 'ko'),
    '5개 중 2개 표시',
  );
  assert.equal(
    translateAppText('Location selected (40.87, -74.01).', 'ko'),
    '위치를 선택했습니다(40.87, -74.01).',
  );
  assert.equal(translateAppText('My custom trail name', 'zh'), 'My custom trail name');
});

test('location controls and permission errors are localized', () => {
  assert.equal(translateAppText('Show my location', 'es'), 'Mostrar mi ubicación');
  assert.equal(translateAppText('Show my location', 'zh'), '显示我的位置');
  assert.equal(translateAppText('Show my location', 'ko'), '내 위치 표시');
  assert.equal(
    translateAppText('Unable to get your location: timeout', 'ko'),
    '현재 위치를 가져올 수 없습니다: timeout',
  );
});
