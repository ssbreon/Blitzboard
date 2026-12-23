/*
 * Blitzboard Studio
 * Copyright (c) 2027 Seventh Star Technologies LLC
 * All Rights Reserved
 */
import { fieldAspectRatio, fieldWindowForPlay } from './playGeometry.js'

// Identify fields that need portrait orientation to preserve usable height.
function isElongatedField(play) {
  return fieldAspectRatio(fieldWindowForPlay(play)) < 1
}

/** Choose portrait only when every printable play has an elongated field. */
export function defaultPrintOrientation(items) {
  const plays = items.filter((item) => item.rowType !== 'grouping')
  return plays.length > 0 && plays.every(isElongatedField) ? 'portrait' : 'landscape'
}

/** Compute the field height available within the selected print layout. */
export function printFieldHeight(sheet, orientation, perPage, showTitle, play) {
  if (orientation === 'landscape') return sheet.height * (perPage === 1 ? 2 / 3 : 1 / 2)

  const footerSpace = 18 + 10
  const titleSpace = showTitle ? (perPage === 1 ? 32 : 24) : 0
  if (perPage === 1) {
    return sheet.height * (isElongatedField(play) ? 1 : 1 / 2) - footerSpace - titleSpace
  }

  return (sheet.height - footerSpace - 12 - perPage * (titleSpace + 18)) / perPage
}