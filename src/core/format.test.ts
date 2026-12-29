import katex from 'katex';
import { describe, expect, it } from 'vitest';
import { parseNumber } from '../components/NumberInput';
import { readable } from '../components/Tex';
import { keyOf } from '../i18n/key';
import { fmt, pow10, texNum, texQ } from './format';

describe('numbers in texts and formulas', () => {
  it('writes ordinary numbers with the significant digits asked for', () => {
    expect([fmt(0), fmt(12.5), fmt(2 / 3, 3), fmt(-41.06), fmt(630957.3), fmt(0.001)]).toEqual(['0', '12.5', '0.667', '-41.06', '631000', '0.001']);
  });

  it('writes very small and very large numbers with a power of ten', () => {
    expect([fmt(8e-4), fmt(-2.5e-6), fmt(1.234e9, 3), fmt(1e7)]).toEqual(['8×10⁻⁴', '-2.5×10⁻⁶', '1.23×10⁹', '1×10⁷']);
    expect([texNum(8e-4), texNum(1.234e9, 3)]).toEqual(['8\\times10^{-4}', '1.23\\times10^{9}']);
    expect(pow10(-12)).toBe('10⁻¹²');
  });

  it('has a sign for values that are not finite', () => {
    expect([fmt(NaN), fmt(Infinity), fmt(-Infinity)]).toEqual(['—', '∞', '-∞']);
    for (const x of [NaN, Infinity, -Infinity]) expect(() => katex.renderToString(texQ(x, 'MPa'), { throwOnError: true, strict: 'error' })).not.toThrow();
  });

  it('puts a power of ten in parentheses before an exponent of its own', () => {
    for (const [tex, out] of [
      [`${texNum(8e-4)}^{0.2}`, '(8\\times10^{-4})^{0.2}'],
      [`${texNum(-3e8)}^2`, '(-3\\times10^{8})^2'],
      [`${texNum(5e-5)}^\\circ`, '{5\\times10^{-5}}^\\circ'],
      [`(${texNum(8e-4)})^{0.2} + 12^{2}`, `(${texNum(8e-4)})^{0.2} + 12^{2}`],
    ]) {
      expect(readable(tex)).toBe(out);
      expect(() => katex.renderToString(readable(tex), { throwOnError: true, strict: 'error' })).not.toThrow();
    }
  });

  it('reads numbers as people type them and as the results show them', () => {
    for (const [text, x] of [
      ['0.5', 0.5],
      ['0,5', 0.5],
      [' 1e3 ', 1000],
      ['+2', 2],
      ['−3', -3],
      ['8×10⁻⁴', 8e-4],
      ['8*10^-4', 8e-4],
      ['1,2 x 10^6', 1.2e6],
      ['3·10⁷', 3e7],
    ] as [string, number][])
      expect(parseNumber(text), text).toBeCloseTo(x, 12);
    for (const text of ['', 'abc', '1,2.3', '1,2,3', '8×', '×10⁻⁴', '5 mm']) expect(parseNumber(text), text).toBeNull();
    for (const x of [8e-4, 1.5e-7, 2.345e8, -4e-5, 12.5, 0.02]) expect(parseNumber(fmt(x))).toBeCloseTo(x, 15);
  });

  it('counts a number with a power of ten as one number of the dictionary', () => {
    expect(keyOf(`slope = ${fmt(8e-4)} h`)).toBe('slope = # h');
  });
});
