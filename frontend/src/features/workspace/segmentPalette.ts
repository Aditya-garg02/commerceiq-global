const segmentOrder = [
  'Champions',
  'Promising customers',
  'Potential loyalists',
  'New customers',
  'Customers needing attention',
  'At risk',
  'Loyal customers',
  'Inactive',
]

export function segmentTone(segment: string) {
  return Math.max(0, segmentOrder.indexOf(segment))
}
