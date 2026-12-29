import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Upload, Link2, X, Image as ImageIcon, Loader2, AlertCircle, CheckCircle2 } from 'lucide-react';
import './MediaUploadModal.css';

interface MediaUploadModalProps {
  open: boolean;
  title?: string;
  multiple?: boolean;
  uploading?: boolean;
  uploadProgress?: string;
  onClose: () => void;
  onUploadFiles: (files: File[]) => Promise<void> | void;
  onAddExternalUrl: (url: string, title?: string) => Promise<void> | void;
}

export default function MediaUploadModal({
  open,
  title = '上传照片 / 填入外链',
  multiple = false,
  uploading = false,
  uploadProgress = '',
  onClose,
  onUploadFiles,
  onAddExternalUrl,
}: MediaUploadModalProps) {
  const [tab, setTab] = useState<'file' | 'url'>('file');
  const [dragOver, setDragOver] = useState(false);
  const [externalUrl, setExternalUrl] = useState('');
  const [externalTitle, setExternalTitle] = useState('');
  const [previewState, setPreviewState] = useState<'idle' | 'ok' | 'error'>('idle');
  const [submittingUrl, setSubmittingUrl] = useState(false);
  const [urlError, setUrlError] = useState('');
  const [fileError, setFileError] = useState('');
  const [submittingFiles, setSubmittingFiles] = useState(false);
  const submitLock = useRef(false);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose); onCloseRef.current = onClose;
  const busyRef = useRef(false); busyRef.current = uploading || submittingUrl || submittingFiles || submitLock.current;

  useEffect(() => {
    if (!open) return;
    setExternalUrl('');
    setExternalTitle('');
    setPreviewState('idle');
    setUrlError('');
    setFileError('');
    setTab('file');
    setDragOver(false);
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const dialog = dialogRef.current;
    const controls = () => Array.from(dialog?.querySelectorAll<HTMLElement>('button,input:not([type="file"]),select,textarea,a[href],[tabindex]') ?? []).filter(element => element.tabIndex >= 0 && !element.matches(':disabled') && element.getClientRects().length > 0);
    (dialog?.querySelector<HTMLElement>('.wc-media-tab.active') || controls()[0] || dialog)?.focus({preventScroll:true});
    const onKey = (e: KeyboardEvent) => {
      if(e.key === 'Escape' && !busyRef.current){e.preventDefault();e.stopPropagation();onCloseRef.current();}
      if(e.key !== 'Tab' || !dialog)return;
      const list=controls(), first=list[0], last=list.at(-1), focused=document.activeElement;
      if(!first||!last){e.preventDefault();return;}
      if(e.shiftKey&&(focused===first||!dialog.contains(focused))){e.preventDefault();last.focus();}
      else if(!e.shiftKey&&(focused===last||!dialog.contains(focused))){e.preventDefault();first.focus();}
    };
    document.addEventListener('keydown', onKey, true);
    return () => {document.removeEventListener('keydown', onKey, true);if(previous?.isConnected)previous.focus({preventScroll:true});};
  }, [open]);

  if (!open) return null;

  const trimmedUrl = externalUrl.trim();
  const isValidHttpUrl = /^https?:\/\/\S+$/i.test(trimmedUrl);

  const handleFiles = async (list: FileList | null) => {
    if (!list?.length || busyRef.current) return;
    setFileError('');
    const matching = Array.from(list).filter(f => /^image\/(jpeg|png|gif|webp|bmp|avif)$/i.test(f.type));
    const seen = new Set<string>();
    const files = matching.filter(f => {
      const key = JSON.stringify([f.name, f.size, f.type, f.lastModified]);
      if (seen.has(key)) return false;
      seen.add(key); return true;
    });
    if (fileInputRef.current) fileInputRef.current.value = '';
    if (!files.length) { setFileError('请选择 JPG、PNG、GIF、WebP、BMP 或 AVIF 图片'); return; }
    submitLock.current = true;
    busyRef.current = true;
    setSubmittingFiles(true);
    try {
      await onUploadFiles(multiple ? files : [files[0]]);
    } catch (err) {
      setFileError(err instanceof Error ? err.message : '上传失败，请重试');
    } finally {
      submitLock.current = false;
      setSubmittingFiles(false);
    }
  };

  const handleSubmitUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busyRef.current) return;
    setUrlError('');
    if (!isValidHttpUrl) {
      setUrlError('请输入有效的 http:// 或 https:// 图片直链地址');
      return;
    }
    submitLock.current = true;
    busyRef.current = true;
    setSubmittingUrl(true);
    try {
      await onAddExternalUrl(trimmedUrl, externalTitle.trim() || undefined);
      setExternalUrl('');
      setExternalTitle('');
      onClose();
    } catch (err) {
      setUrlError(err instanceof Error ? err.message : '添加外链失败');
    } finally {
      submitLock.current = false;
      setSubmittingUrl(false);
    }
  };

  const busy = uploading || submittingUrl || submittingFiles;

  return createPortal(
    <div
      className="wc-media-modal-backdrop"
      role="presentation"

      onClick={(e) => {
        if (e.target === e.currentTarget && !busy) onClose();
      }}
    >
      <div ref={dialogRef} className="wc-media-modal" role="dialog" aria-modal="true" aria-label={title} tabIndex={-1}>
        <div className="wc-media-modal-header">
          <div className="wc-media-modal-title-wrap">
            <span className="wc-media-modal-icon">
              <ImageIcon size={17} />
            </span>
            <div>
              <h3 className="wc-media-modal-title">{title}</h3>
              <p className="wc-media-modal-sub">支持本地上传图片文件或直接粘贴图片外链</p>
            </div>
          </div>
          <button
            type="button"
            className="wc-icon-btn"
            onClick={onClose}
            disabled={busy}
            title="关闭"
          >
            <X size={16} />
          </button>
        </div>

        <div className="wc-media-modal-tabs">
          <button
            type="button"
            className={`wc-media-tab ${tab === 'file' ? 'active' : ''}`} aria-pressed={tab === 'file'}
            onClick={() => setTab('file')}
            disabled={busy}
          >
            <Upload size={14} /> 本地上传
          </button>
          <button
            type="button"
            className={`wc-media-tab ${tab === 'url' ? 'active' : ''}`} aria-pressed={tab === 'url'}
            onClick={() => setTab('url')}
            disabled={busy}
          >
            <Link2 size={14} /> 图片外链
          </button>
        </div>

        <div className="wc-media-modal-body">
          {tab === 'file' ? (
            <>
            <div
              className={`wc-media-dropzone ${dragOver ? 'drag-over' : ''}`}
              role="button"
              aria-label="选择本地图片"
              aria-disabled={busy}
              tabIndex={busy?-1:0}
              onKeyDown={event=>{if(!busy&&(event.key==='Enter'||event.key===' ')){event.preventDefault();fileInputRef.current?.click();}}}
              onClick={() => !busy && fileInputRef.current?.click()}
              onDragOver={(e) => {
                e.preventDefault();
                setDragOver(true);
              }}
              onDragLeave={() => setDragOver(false)}
              onDrop={(e) => {
                e.preventDefault();
                setDragOver(false);
                if (!busy) handleFiles(e.dataTransfer.files);
              }}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/gif,image/webp,image/bmp,image/avif"
                multiple={multiple}
                style={{ display: 'none' }}
                onChange={(e) => handleFiles(e.target.files)}
              />
              {uploading || submittingFiles ? (
                <div className="wc-media-uploading">
                  <Loader2 size={28} className="wc-spinner" />
                  <span>{uploadProgress || '正在上传图片...'}</span>
                </div>
              ) : (
                <>
                  <span className="wc-media-drop-ico">
                    <Upload size={24} />
                  </span>
                  <div className="wc-media-drop-main">
                    点击选择或拖拽图片到此处{multiple ? '（支持多选）' : ''}
                  </div>
                  <div className="wc-media-drop-hint">支持 JPG、PNG、WebP、GIF、AVIF 格式</div>
                </>
              )}
            </div>
            {fileError && <div className="wc-media-error" role="alert">{fileError}</div>}
            </>
          ) : (
            <form className="wc-media-url-form" onSubmit={handleSubmitUrl}>
              <div className="wc-field">
                <label className="wc-label" htmlFor="wc-ext-img-url">
                  图片直链地址 <span className="wc-required">*</span>
                </label>
                <input
                  id="wc-ext-img-url"
                  type="url"
                  className="wc-input"
                  value={externalUrl}
                  onChange={(e) => {
                    setExternalUrl(e.target.value);
                    setPreviewState('idle');
                    setUrlError('');
                  }}
                  placeholder="https://img.example.com/file/photo.jpg"
                  autoFocus
                  disabled={busy}
                  required
                />
              </div>

              <div className="wc-field">
                <label className="wc-label" htmlFor="wc-ext-img-title">
                  图片标题 / 描述（可选）
                </label>
                <input
                  id="wc-ext-img-title"
                  type="text"
                  className="wc-input"
                  value={externalTitle}
                  onChange={(e) => setExternalTitle(e.target.value)}
                  placeholder="例如：风景照、封面图"
                  disabled={busy}
                />
              </div>

              {isValidHttpUrl && (
                <div className="wc-media-preview-box">
                  <img
                    key={trimmedUrl}
                    src={trimmedUrl}
                    alt={externalTitle || '外链预览'}
                    referrerPolicy="no-referrer"
                    className={`wc-media-preview-img ${previewState === 'error' ? 'hidden' : ''}`}
                    onLoad={() => setPreviewState('ok')}
                    onError={() => setPreviewState('error')}
                  />
                  {previewState === 'ok' && (
                    <div className="wc-media-preview-badge ok">
                      <CheckCircle2 size={13} /> 预览正常
                    </div>
                  )}
                  {previewState === 'error' && (
                    <div className="wc-media-preview-warn">
                      <AlertCircle size={15} />
                      <span>
                        当前链接无法作为图片直接显示，请确认填写的是<strong>图片文件直链</strong>（如{' '}
                        <code>.../file/xxx.jpg</code>），而非图床预览网页（如 <code>/?photo=...</code>）。
                      </span>
                    </div>
                  )}
                </div>
              )}

              {urlError && <div className="wc-media-error" role="alert">{urlError}</div>}

              <div className="wc-media-modal-actions">
                <button type="button" className="wc-btn wc-btn-ghost" onClick={onClose} disabled={busy}>
                  取消
                </button>
                <button type="submit" className="wc-btn wc-btn-primary" disabled={busy || !isValidHttpUrl}>
                  {submittingUrl ? <Loader2 size={14} className="wc-spinner" /> : <Link2 size={14} />}
                  {submittingUrl ? '添加中...' : '确认添加'}
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>,
    document.body
  );
}
