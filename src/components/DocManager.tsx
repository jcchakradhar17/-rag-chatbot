import React, { useState, useRef } from 'react';
import { 
  Upload, 
  Plus, 
  Trash2, 
  Eye, 
  FileText, 
  Settings2,
  Link as LinkIcon
} from 'lucide-react';
import { Document, Chunk, ChunkingOptions } from '../utils/ragEngine';

interface DocManagerProps {
  documents: Document[];
  chunks: Chunk[];
  activeDocId: string | null;
  chunkOptions: ChunkingOptions;
  onAddDocument: (title: string, content: string) => void;
  onDeleteDocument: (docId: string) => void;
  onSetActiveDoc: (docId: string | null) => void;
  onSettingsChange: (options: ChunkingOptions) => void;
}

export default function DocManager({
  documents,
  chunks,
  activeDocId,
  chunkOptions,
  onAddDocument,
  onDeleteDocument,
  onSetActiveDoc,
  onSettingsChange,
}: DocManagerProps) {
  const [pasteTitle, setPasteTitle] = useState('');
  const [pasteContent, setPasteContent] = useState('');
  const [showPasteForm, setShowPasteForm] = useState(false);
  const [importUrl, setImportUrl] = useState('');
  const [isFetchingUrl, setIsFetchingUrl] = useState(false);
  const [urlError, setUrlError] = useState<string | null>(null);
  const [showUrlForm, setShowUrlForm] = useState(false);
  const [viewingChunksDocId, setViewingChunksDocId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const handleUrlSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!importUrl.trim()) return;
    setIsFetchingUrl(true);
    setUrlError(null);
    try {
      const response = await fetch(importUrl);
      if (!response.ok) {
        throw new Error(`Failed to fetch URL: ${response.status} ${response.statusText}`);
      }
      const text = await response.text();
      
      let title = 'URL Import';
      try {
        const urlObj = new URL(importUrl);
        const pathname = urlObj.pathname;
        const parts = pathname.split('/');
        const lastPart = parts[parts.length - 1];
        if (lastPart) {
          title = decodeURIComponent(lastPart);
        } else {
          title = urlObj.hostname;
        }
      } catch (_) {}

      onAddDocument(title, text);
      setImportUrl('');
      setShowUrlForm(false);
    } catch (err: any) {
      console.error(err);
      setUrlError(err.message || 'Failed to fetch content. Ensure the URL is correct and supports CORS.');
    } finally {
      setIsFetchingUrl(false);
    }
  };

  // File Upload Handler
  const handleFileUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = e.target.files;
    if (!files || files.length === 0) return;

    Array.from(files).forEach(file => {
      const reader = new FileReader();
      reader.onload = (event) => {
        const text = event.target?.result as string;
        if (text) {
          // Use filename without extension as title
          const title = file.name.replace(/\.[^/.]+$/, "");
          onAddDocument(title, text);
        }
      };
      reader.readAsText(file);
    });

    // Reset input
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  const handlePasteSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!pasteTitle.trim() || !pasteContent.trim()) return;
    onAddDocument(pasteTitle.trim(), pasteContent.trim());
    setPasteTitle('');
    setPasteContent('');
    setShowPasteForm(false);
  };

  const handleDragOver = (e: React.DragEvent) => {
    e.preventDefault();
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    const files = e.dataTransfer.files;
    if (!files || files.length === 0) return;

    Array.from(files).forEach(file => {
      const reader = new FileReader();
      reader.onload = (event) => {
        const text = event.target?.result as string;
        if (text) {
          const title = file.name.replace(/\.[^/.]+$/, "");
          onAddDocument(title, text);
        }
      };
      reader.readAsText(file);
    });
  };

  // Get chunks for a specific document to preview
  const getDocChunks = (docId: string): Chunk[] => {
    return chunks.filter(c => c.docId === docId);
  };

  const viewingDoc = documents.find(d => d.id === viewingChunksDocId);
  const docChunks = viewingChunksDocId ? getDocChunks(viewingChunksDocId) : [];

  return (
    <div className="sidebar-left">
      <div className="sidebar-header">
        <FileText size={22} className="text-cyan" style={{ color: 'var(--accent-cyan)' }} />
        <h1>Document Center</h1>
      </div>

      <div className="sidebar-content">
        {/* 1. CHUNKING CONFIGURATION */}
        <div className="glass-panel chunk-config-box" style={{ padding: '14px', border: '1px solid var(--border-color)' }}>
          <h2 style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.95rem', marginBottom: '12px' }}>
            <Settings2 size={16} style={{ color: 'var(--accent-cyan)' }} />
            Chunking Settings
          </h2>
          
          <div className="flex-column" style={{ gap: '12px' }}>
            {/* Strategy */}
            <div className="config-group">
              <label className="config-label">Split Strategy</label>
              <div className="toggle-switch">
                <button 
                  id="doc-strategy-char-btn"
                  className={`toggle-option ${chunkOptions.splitStrategy === 'character' ? 'active cyan' : ''}`}
                  onClick={() => onSettingsChange({ ...chunkOptions, splitStrategy: 'character' })}
                >
                  Characters
                </button>
                <button 
                  id="doc-strategy-word-btn"
                  className={`toggle-option ${chunkOptions.splitStrategy === 'word' ? 'active cyan' : ''}`}
                  onClick={() => onSettingsChange({ ...chunkOptions, splitStrategy: 'word' })}
                >
                  Words
                </button>
              </div>
            </div>

            {/* Chunk Size */}
            <div className="config-group">
              <label className="config-label">
                Chunk Size 
                <span className="config-val">
                  {chunkOptions.chunkSize} {chunkOptions.splitStrategy === 'character' ? 'chars' : 'words'}
                </span>
              </label>
              <input 
                id="doc-chunk-size-slider"
                type="range" 
                min={chunkOptions.splitStrategy === 'character' ? 100 : 20} 
                max={chunkOptions.splitStrategy === 'character' ? 3000 : 800} 
                step={chunkOptions.splitStrategy === 'character' ? 50 : 10}
                value={chunkOptions.chunkSize} 
                onChange={(e) => onSettingsChange({ ...chunkOptions, chunkSize: parseInt(e.target.value) })}
                className="slider-input"
              />
            </div>

            {/* Chunk Overlap */}
            <div className="config-group">
              <label className="config-label">
                Overlap 
                <span className="config-val">
                  {chunkOptions.chunkOverlap} {chunkOptions.splitStrategy === 'character' ? 'chars' : 'words'}
                </span>
              </label>
              <input 
                id="doc-chunk-overlap-slider"
                type="range" 
                min={0} 
                max={chunkOptions.splitStrategy === 'character' ? 800 : 200} 
                step={chunkOptions.splitStrategy === 'character' ? 10 : 5}
                value={chunkOptions.chunkOverlap} 
                onChange={(e) => onSettingsChange({ ...chunkOptions, chunkOverlap: Math.min(parseInt(e.target.value), chunkOptions.chunkSize - 10) })}
                className="slider-input"
              />
            </div>
          </div>
        </div>

        {/* 2. UPLOAD & INGEST ZONE */}
        <div 
          id="doc-upload-trigger-area"
          className="doc-upload-zone"
          onDragOver={handleDragOver}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
        >
          <Upload size={24} className="doc-upload-icon" />
          <p style={{ fontSize: '0.85rem', fontWeight: 500, marginBottom: '4px' }}>Drag & Drop Files</p>
          <p style={{ fontSize: '0.7rem', color: 'var(--text-secondary)' }}>Accepts .txt, .md files</p>
          <input 
            id="doc-file-upload-input"
            type="file" 
            ref={fileInputRef} 
            onChange={handleFileUpload} 
            accept=".txt,.md,.markdown" 
            multiple 
            style={{ display: 'none' }} 
          />
        </div>

        {/* Paste / URL Ingestion Options */}
        {!showPasteForm && !showUrlForm ? (
          <div className="flex-row" style={{ gap: '8px' }}>
            <button 
              id="doc-paste-toggle-btn"
              className="btn btn-secondary" 
              onClick={() => setShowPasteForm(true)}
              style={{ flex: 1, fontSize: '0.8rem', padding: '8px 4px' }}
            >
              <Plus size={14} /> Paste Text
            </button>
            <button 
              id="doc-url-toggle-btn"
              className="btn btn-secondary" 
              onClick={() => setShowUrlForm(true)}
              style={{ flex: 1, fontSize: '0.8rem', padding: '8px 4px' }}
            >
              <LinkIcon size={14} /> Import Link
            </button>
          </div>
        ) : showPasteForm ? (
          <form onSubmit={handlePasteSubmit} className="glass-panel" style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <h4 style={{ fontSize: '0.8rem', color: 'var(--text-primary)' }}>Paste Text Snippet</h4>
            <input 
              id="doc-paste-title-input"
              type="text" 
              placeholder="Document Title (e.g. FAQ)" 
              value={pasteTitle}
              onChange={(e) => setPasteTitle(e.target.value)}
              className="input-field"
              style={{ padding: '6px 10px', fontSize: '0.8rem' }}
              required
            />
            <textarea 
              id="doc-paste-content-input"
              placeholder="Paste content here..." 
              value={pasteContent}
              onChange={(e) => setPasteContent(e.target.value)}
              className="input-field"
              style={{ minHeight: '80px', padding: '6px 10px', fontSize: '0.8rem', resize: 'vertical' }}
              required
            />
            <div className="flex-row" style={{ gap: '8px', justifyContent: 'flex-end' }}>
              <button 
                id="doc-paste-cancel-btn"
                type="button" 
                className="btn btn-secondary" 
                onClick={() => setShowPasteForm(false)}
                style={{ fontSize: '0.75rem', padding: '6px 10px' }}
              >
                Cancel
              </button>
              <button 
                id="doc-paste-save-btn"
                type="submit" 
                className="btn btn-primary"
                style={{ fontSize: '0.75rem', padding: '6px 10px' }}
              >
                Save
              </button>
            </div>
          </form>
        ) : (
          <form onSubmit={handleUrlSubmit} className="glass-panel" style={{ padding: '12px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
            <h4 style={{ fontSize: '0.8rem', color: 'var(--text-primary)' }}>Import from Git / Web Link</h4>
            <input 
              id="doc-url-input"
              type="url" 
              placeholder="https://raw.githubusercontent.com/..." 
              value={importUrl}
              onChange={(e) => setImportUrl(e.target.value)}
              className="input-field"
              style={{ padding: '6px 10px', fontSize: '0.8rem' }}
              required
            />
            
            <p style={{ fontSize: '0.7rem', color: 'var(--text-muted)', lineHeight: '1.3' }}>
              💡 Use a raw code URL (e.g. <code>raw.githubusercontent.com</code>) to retrieve files from your repositories.
            </p>

            {urlError && (
              <div style={{ color: 'var(--color-error)', fontSize: '0.75rem', background: 'rgba(255, 23, 68, 0.1)', padding: '6px 10px', borderRadius: '4px', border: '1px solid rgba(255, 23, 68, 0.2)' }}>
                {urlError}
              </div>
            )}

            <div className="flex-row" style={{ gap: '8px', justifyContent: 'flex-end' }}>
              <button 
                id="doc-url-cancel-btn"
                type="button" 
                className="btn btn-secondary" 
                onClick={() => { setShowUrlForm(false); setUrlError(null); setImportUrl(''); }}
                style={{ fontSize: '0.75rem', padding: '6px 10px' }}
              >
                Cancel
              </button>
              <button 
                id="doc-url-fetch-btn"
                type="submit" 
                className="btn btn-primary"
                style={{ fontSize: '0.75rem', padding: '6px 10px' }}
                disabled={isFetchingUrl}
              >
                {isFetchingUrl ? 'Fetching...' : 'Fetch & Index'}
              </button>
            </div>
          </form>
        )}

        {/* 3. DOCUMENT LIST */}
        <div className="flex-column" style={{ gap: '8px' }}>
          <h3 style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Indexed Documents ({documents.length})</h3>
          
          {documents.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '24px 10px', color: 'var(--text-muted)', fontSize: '0.8rem', border: '1px dashed var(--border-color)', borderRadius: '8px' }}>
              No documents added yet. Upload files or select samples to begin.
            </div>
          ) : (
            <div className="doc-list">
              {documents.map(doc => (
                <div 
                  key={doc.id} 
                  className={`doc-item ${activeDocId === doc.id ? 'active' : ''}`}
                  onClick={() => onSetActiveDoc(doc.id)}
                >
                  <div className="flex-row justify-between align-center">
                    <span className="doc-item-title">{doc.title}</span>
                    <div className="flex-row" style={{ gap: '2px' }} onClick={e => e.stopPropagation()}>
                      <button 
                        className="btn-icon" 
                        title="View Chunks"
                        onClick={() => setViewingChunksDocId(doc.id)}
                      >
                        <Eye size={14} />
                      </button>
                      <button 
                        className="btn-icon" 
                        title="Delete Document"
                        style={{ color: 'rgba(255, 23, 68, 0.7)' }}
                        onClick={() => onDeleteDocument(doc.id)}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                  <div className="doc-item-meta">
                    <span>{doc.charCount} chars</span>
                    <span>•</span>
                    <span>{doc.chunksCount} chunks</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* CHUNKS PREVIEW OVERLAY / DRAWER */}
      {viewingChunksDocId && viewingDoc && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          width: '100vw',
          height: '100vh',
          background: 'rgba(0, 0, 0, 0.75)',
          backdropFilter: 'blur(4px)',
          zIndex: 1000,
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          animation: 'fadeIn 0.2s ease',
        }} onClick={() => setViewingChunksDocId(null)}>
          <div 
            className="glass-panel flex-column" 
            style={{
              width: '90%',
              maxWidth: '680px',
              height: '80vh',
              padding: '24px',
              zIndex: 1001,
              outline: 'none',
            }}
            onClick={e => e.stopPropagation()}
          >
            <div className="flex-row justify-between align-center" style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '16px', marginBottom: '16px' }}>
              <div className="flex-column">
                <h2 style={{ fontSize: '1.2rem', marginBottom: '4px' }}>Chunk Inspector</h2>
                <p style={{ fontSize: '0.8rem', color: 'var(--text-secondary)' }}>
                  Document: <strong>{viewingDoc.title}</strong> ({viewingDoc.chunksCount} chunks generated)
                </p>
              </div>
              <button 
                className="btn btn-secondary" 
                onClick={() => setViewingChunksDocId(null)}
                style={{ padding: '6px 12px', fontSize: '0.8rem' }}
              >
                Close
              </button>
            </div>

            <div style={{ flex: 1, overflowY: 'auto', paddingRight: '4px' }}>
              <div className="chunk-viz-container">
                {docChunks.map((chunk, index) => (
                  <div key={chunk.id} className="flex-column" style={{ gap: '6px' }}>
                    <div className="flex-row justify-between align-center">
                      <span className={`chunk-badge chunk-highlight-${index % 4}`}>
                        Chunk #{index + 1}
                      </span>
                      <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontFamily: 'var(--font-mono)' }}>
                        chars: {chunk.startIndex}-{chunk.endIndex} ({chunk.text.length} chars)
                      </span>
                    </div>
                    <div className="chunk-card">
                      {chunk.text}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
