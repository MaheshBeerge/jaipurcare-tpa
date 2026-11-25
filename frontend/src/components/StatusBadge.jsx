import React from 'react';

const STATUS_STYLE = {
  scheduled: 'badge-info',
  checked_in: 'badge-warn',
  completed: 'badge-success',
  discharged: 'badge-success',
  dispensed: 'badge-success',
  settled: 'badge-success',
  issued: 'badge-info',
  preauth_approved: 'badge-info',
  admitted: 'badge-warn',
  pending: 'badge-warn',
  queried: 'badge-danger',
  missing_discharge: 'badge-danger',
  cancelled: 'badge-danger',
  void: 'badge-danger',
};

export default function StatusBadge({ value }) {
  const cls = STATUS_STYLE[value] || '';
  return <span className={`badge ${cls}`}>{String(value || '').replace(/_/g, ' ')}</span>;
}
