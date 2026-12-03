'use client';

import { useEffect, useState } from 'react';
import type { MappingRow } from '@/lib/column-mapping';
import styles from './MappingModal.module.css';

interface MappingModalProps {
  open: boolean;
  title: string;
  subtitle?: string;
  confirmLabel?: string;
  uploadedHeaders: string[];
  samples: Record<string, string[]>;
  rows: MappingRow[];
  onChangeRows: (next: MappingRow[]) => void;
  onReset: () => void;
  onConfirm: () => void;
  onClose: () => void;
}

type FilterTab = 'all' | 'attention' | 'off';

export function MappingModal({
  open,
  title,
  subtitle = 'Auto-mapped from uploaded headers and sample values. Adjust any column or switch off unused fields.',
  confirmLabel = 'Confirm and format',
  uploadedHeaders,
  samples,
  rows,
  onChangeRows,
  onReset,
  onConfirm,
  onClose,
}: MappingModalProps) {
  const [filter, setFilter] = useState<FilterTab>('all');
  const [shakeReq, setShakeReq] = useState(false);
  const [errorText, setErrorText] = useState('');

  useEffect(() => {
    if (!open) return;
    setFilter('all');
    setErrorText('');
    setShakeReq(false);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const attentionCount = rows.filter(r => r.enabled && (!r.source || r.status === 'ai')).length;
  const offCount = rows.filter(r => !r.enabled).length;
  const activeCount = rows.filter(r => r.enabled).length;
  const unmappedActive = rows.filter(r => r.enabled && !r.source).length;

  const visibleRows = rows.filter(r => {
    if (filter === 'attention') return r.enabled && (!r.source || r.status === 'ai');
    if (filter === 'off') return !r.enabled;
    return true;
  });

  function updateRow(target: string, patch: Partial<MappingRow>) {
    setErrorText('');
    onChangeRows(rows.map(r => (r.target === target ? { ...r, ...patch } : r)));
  }

  function handleConfirmClick() {
    const missingReq = rows.filter(r => r.enabled && r.required && !r.source);
    if (missingReq.length > 0) {
      setShakeReq(true);
      setFilter('attention');
      setErrorText(`Select a column for ${missingReq.map(r => r.label).join(', ')} or switch it off.`);
      setTimeout(() => setShakeReq(false), 400);
      return;
    }
    onConfirm();
  }

  return (
    <div className={styles.backdrop} onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className={styles.modal} role="dialog" aria-modal="true" aria-labelledby="mapping-modal-title">
        <div className={styles.header}>
          <div>
            <h2 id="mapping-modal-title" className={styles.title}>{title}</h2>
            <p className={styles.sub}>{subtitle}</p>
          </div>
          <button type="button" className={styles.closeBtn} onClick={onClose} aria-label="Close mapping dialog">
            &times;
          </button>
        </div>

        <div className={styles.filterBar}>
          <div className={styles.tabs}>
            <button
              type="button"
              className={`${styles.tab} ${filter === 'all' ? styles.tabActive : ''}`}
              onClick={() => setFilter('all')}
            >
              All ({rows.length})
            </button>
            <button
              type="button"
              className={`${styles.tab} ${filter === 'attention' ? styles.tabActive : ''}`}
              onClick={() => setFilter('attention')}
            >
              Needs review ({attentionCount})
            </button>
            <button
              type="button"
              className={`${styles.tab} ${filter === 'off' ? styles.tabActive : ''}`}
              onClick={() => setFilter('off')}
            >
              Turned off ({offCount})
            </button>
          </div>
          <span className={`${styles.health} ${unmappedActive > 0 ? styles.healthWarn : styles.healthOk}`}>
            {unmappedActive > 0 ? `${unmappedActive} unmapped active` : 'All active mapped'}
          </span>
        </div>

        <div className={styles.list}>
          {visibleRows.length === 0 ? (
            <div className={styles.empty}>No columns match this filter.</div>
          ) : (
            visibleRows.map(r => {
              const isMissingReq = r.enabled && r.required && !r.source;
              const badgeClass = !r.enabled
                ? styles.badgeOff
                : r.source
                  ? (r.status === 'ai' ? styles.badgeAi : styles.badgeMatched)
                  : styles.badgeMissing;
              const badgeText = !r.enabled
                ? 'Skipped'
                : r.source
                  ? (r.status === 'ai' ? 'Auto-detected' : 'Matched')
                  : (r.required ? 'Required' : 'Unmapped');
              const rowSamples = r.source && samples[r.source]?.length
                ? `Samples: "${samples[r.source].join('", "')}"`
                : 'No uploaded column selected';

              return (
                <div
                  key={r.target}
                  className={`${styles.row} ${!r.enabled ? styles.rowOff : ''} ${shakeReq && isMissingReq ? styles.rowShake : ''}`}
                >
                  <div className={styles.rowLeft}>
                    <div className={styles.rowTitle}>
                      <span className={styles.fieldLabel}>{r.label}</span>
                      <span className={styles.fieldKey}>{r.target}</span>
                      <span className={badgeClass}>{badgeText}</span>
                    </div>
                    <div className={styles.samples} title={rowSamples}>{rowSamples}</div>
                  </div>

                  <div className={styles.rowRight}>
                    <select
                      className={styles.select}
                      value={r.source}
                      disabled={!r.enabled}
                      aria-label={`Source column for ${r.label}`}
                      onChange={e => updateRow(r.target, {
                        source: e.target.value,
                        status: e.target.value ? 'matched' : 'missing',
                      })}
                    >
                      <option value="">Leave blank</option>
                      {uploadedHeaders.map(h => (
                        <option key={h} value={h}>{h}</option>
                      ))}
                    </select>

                    <button
                      type="button"
                      role="switch"
                      aria-checked={r.enabled}
                      aria-label={`Include ${r.label}`}
                      className={`${styles.switch} ${r.enabled ? styles.switchOn : ''}`}
                      onClick={() => updateRow(r.target, { enabled: !r.enabled })}
                    >
                      <span className={styles.thumb} />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>

        {errorText && <div className={styles.errorMsg}>{errorText}</div>}

        <div className={styles.footer}>
          <button type="button" className={styles.btnSecondary} onClick={onReset}>
            Reset to auto-map
          </button>
          <div className={styles.footerRight}>
            <span className={styles.meta}>{activeCount} of {rows.length} columns kept</span>
            <button type="button" className={styles.btnPrimary} onClick={handleConfirmClick}>
              {confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
