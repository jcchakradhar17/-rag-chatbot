import React, { useState } from 'react';
import { 
  BarChart3, 
  Terminal, 
  SlidersHorizontal, 
  Eye, 
  EyeOff, 
  Info,
  ChevronDown
} from 'lucide-react';
import { SimilarityResult, GenerationSettings } from '../utils/ragEngine';

interface RagInspectorProps {
  lastSearchQuery: string;
  searchResults: SimilarityResult[];
  lastSystemPrompt: string;
  lastUserPrompt: string;
  settings: GenerationSettings;
  onSettingsChange: (settings: GenerationSettings) => void;
}

type TabType = 'retrieval' | 'prompt' | 'config';

export default function RagInspector({
  lastSearchQuery,
  searchResults,
  lastSystemPrompt,
  lastUserPrompt,
  settings,
  onSettingsChange,
}: RagInspectorProps) {
  const [activeTab, setActiveTab] = useState<TabType>('retrieval');
  const [showApiKey, setShowApiKey] = useState(false);

  const handleModeChange = (mode: 'api' | 'local') => {
    onSettingsChange({
      ...settings,
      mode,
    });
  };

  const handleApiKeyChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onSettingsChange({
      ...settings,
      apiKey: e.target.value,
    });
  };

  const handleModelChange = (e: React.ChangeEvent<HTMLSelectElement>) => {
    onSettingsChange({
      ...settings,
      model: e.target.value,
    });
  };

  const handleTopKChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onSettingsChange({
      ...settings,
      topK: parseInt(e.target.value),
    });
  };

  const handleTempChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onSettingsChange({
      ...settings,
      temperature: parseFloat(e.target.value),
    });
  };

  const handleTokensChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    onSettingsChange({
      ...settings,
      maxTokens: parseInt(e.target.value),
    });
  };

  return (
    <div className="inspector-right">
      {/* INSPECTOR HEADER & TABS */}
      <div className="inspector-header">
        <h2 style={{ fontSize: '1rem', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '8px' }}>
          <SlidersHorizontal size={18} style={{ color: 'var(--accent-cyan)' }} />
          RAG Pipeline Inspector
        </h2>

        <div className="inspector-tabs">
          <button 
            id="inspector-tab-retrieval"
            className={`inspector-tab ${activeTab === 'retrieval' ? 'active' : ''}`}
            onClick={() => setActiveTab('retrieval')}
          >
            <BarChart3 size={13} style={{ marginRight: '4px', display: 'inline' }} />
            Similarity
          </button>
          <button 
            id="inspector-tab-prompt"
            className={`inspector-tab ${activeTab === 'prompt' ? 'active' : ''}`}
            onClick={() => setActiveTab('prompt')}
          >
            <Terminal size={13} style={{ marginRight: '4px', display: 'inline' }} />
            Prompt Context
          </button>
          <button 
            id="inspector-tab-config"
            className={`inspector-tab ${activeTab === 'config' ? 'active' : ''}`}
            onClick={() => setActiveTab('config')}
          >
            <SlidersHorizontal size={13} style={{ marginRight: '4px', display: 'inline' }} />
            Settings
          </button>
        </div>
      </div>

      {/* INSPECTOR CONTENT PANELS */}
      <div className="inspector-content">
        
        {/* TAB 1: SIMILARITY SCORES */}
        {activeTab === 'retrieval' && (
          <div className="flex-column" style={{ gap: '16px' }}>
            <h3 style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Retrieval Vector Space</h3>
            
            {!lastSearchQuery ? (
              <div style={{ textAlign: 'center', padding: '32px 16px', color: 'var(--text-muted)', fontSize: '0.8rem', border: '1px dashed var(--border-color)', borderRadius: '8px' }}>
                No active query. Submit a chat message to inspect retrieval scores.
              </div>
            ) : (
              <div className="scores-visualizer">
                <div style={{ fontSize: '0.8rem', color: 'var(--text-secondary)', marginBottom: '4px' }}>
                  Query: <strong style={{ color: 'var(--text-primary)' }}>"{lastSearchQuery}"</strong>
                </div>

                <div className="flex-column" style={{ gap: '14px' }}>
                  {searchResults.slice(0, 6).map((res, index) => {
                    const pct = Math.round(res.score * 100);
                    return (
                      <div key={res.chunk.id} className="score-chart-item">
                        <div className="score-chart-labels">
                          <span className="score-chart-title" title={res.chunk.text}>
                            #{index + 1} - {res.chunk.docTitle}
                          </span>
                          <span className="score-chart-val">{res.score.toFixed(3)}</span>
                        </div>
                        <div className="score-chart-track">
                          <div 
                            className="score-chart-fill" 
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <p style={{ 
                          fontSize: '0.75rem', 
                          color: 'var(--text-muted)', 
                          whiteSpace: 'nowrap', 
                          overflow: 'hidden', 
                          textOverflow: 'ellipsis',
                          marginTop: '2px' 
                        }}>
                          "{res.chunk.text}"
                        </p>
                      </div>
                    );
                  })}
                  {searchResults.length === 0 && (
                    <div style={{ fontSize: '0.8rem', color: 'var(--color-warning)', fontStyle: 'italic' }}>
                      No matching documents found in index.
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: PROMPT CONTEXT */}
        {activeTab === 'prompt' && (
          <div className="flex-column" style={{ gap: '12px' }}>
            <h3 style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>Assembled Prompt Payload</h3>
            
            {!lastSystemPrompt && !lastUserPrompt ? (
              <div style={{ textAlign: 'center', padding: '32px 16px', color: 'var(--text-muted)', fontSize: '0.8rem', border: '1px dashed var(--border-color)', borderRadius: '8px' }}>
                No active prompt payload. Submit a chat query to compile the system-context prompts.
              </div>
            ) : (
              <div className="flex-column" style={{ gap: '12px' }}>
                <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
                  This is the exact string passed to the LLM backend for response generation.
                </p>
                
                <div className="prompt-viewer-box">
                  <div className="prompt-viewer-heading">System Prompt</div>
                  {lastSystemPrompt}
                  
                  <div className="prompt-viewer-heading" style={{ marginTop: '20px' }}>User Context & Prompt</div>
                  {lastUserPrompt}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: CONFIGURATION SETTINGS */}
        {activeTab === 'config' && (
          <div className="flex-column" style={{ gap: '20px' }}>
            
            {/* Mode Switcher */}
            <div className="config-group">
              <label className="config-label">RAG Engine Mode</label>
              <div className="toggle-switch">
                <button 
                  id="config-mode-local-btn"
                  className={`toggle-option ${settings.mode === 'local' ? 'active cyan' : ''}`}
                  onClick={() => handleModeChange('local')}
                >
                  Offline Simulator
                </button>
                <button 
                  id="config-mode-api-btn"
                  className={`toggle-option ${settings.mode === 'api' ? 'active cyan' : ''}`}
                  onClick={() => handleModeChange('api')}
                >
                  Gemini API
                </button>
              </div>
            </div>

            {/* API Key Input */}
            {settings.mode === 'api' && (
              <div className="config-group">
                <label className="config-label">Gemini API Key</label>
                <div className="flex-row" style={{ position: 'relative', width: '100%' }}>
                  <input 
                    id="config-api-key-input"
                    type={showApiKey ? 'text' : 'password'}
                    placeholder="AIzaSy..."
                    value={settings.apiKey}
                    onChange={handleApiKeyChange}
                    className="input-field"
                    style={{ width: '100%', paddingRight: '40px' }}
                  />
                  <button 
                    id="config-api-key-toggle-btn"
                    type="button"
                    onClick={() => setShowApiKey(!showApiKey)}
                    style={{
                      position: 'absolute',
                      right: '10px',
                      top: '50%',
                      transform: 'translateY(-50%)',
                      background: 'none',
                      border: 'none',
                      color: 'var(--text-secondary)',
                      cursor: 'pointer'
                    }}
                  >
                    {showApiKey ? <EyeOff size={16} /> : <Eye size={16} />}
                  </button>
                </div>
                <div className="flex-row align-center" style={{ gap: '6px', color: 'var(--text-muted)', fontSize: '0.75rem', marginTop: '4px' }}>
                  <Info size={12} style={{ color: 'var(--accent-cyan)', flexShrink: 0 }} />
                  <span>Saved locally in browser localStorage. Never sent to any external server.</span>
                </div>
              </div>
            )}

            {/* Model Select */}
            {settings.mode === 'api' && (
              <div className="config-group">
                <label className="config-label">Generation Model</label>
                <div className="select-wrapper">
                  <select 
                    id="config-model-select"
                    value={settings.model} 
                    onChange={handleModelChange}
                    className="select-input"
                  >
                    <option value="gemini-2.5-flash">gemini-2.5-flash (recommended)</option>
                    <option value="gemini-1.5-flash">gemini-1.5-flash</option>
                    <option value="gemini-1.5-pro">gemini-1.5-pro</option>
                  </select>
                  <ChevronDown size={16} className="select-icon" />
                </div>
              </div>
            )}

            {/* Top-K Chunks Slider */}
            <div className="config-group">
              <label className="config-label">
                Retrieve Count (Top K)
                <span className="config-val">{settings.topK} chunks</span>
              </label>
              <input 
                id="config-top-k-slider"
                type="range" 
                min={1} 
                max={5} 
                step={1}
                value={settings.topK}
                onChange={handleTopKChange}
                className="slider-input"
              />
            </div>

            {/* Temperature Slider */}
            <div className="config-group">
              <label className="config-label">
                Temperature (Creativity)
                <span className="config-val">{settings.temperature}</span>
              </label>
              <input 
                id="config-temp-slider"
                type="range" 
                min={0} 
                max={1} 
                step={0.1}
                value={settings.temperature}
                onChange={handleTempChange}
                className="slider-input"
              />
            </div>

            {/* Max Output Tokens Slider */}
            <div className="config-group">
              <label className="config-label">
                Max Tokens
                <span className="config-val">{settings.maxTokens} tokens</span>
              </label>
              <input 
                id="config-tokens-slider"
                type="range" 
                min={100} 
                max={2000} 
                step={50}
                value={settings.maxTokens}
                onChange={handleTokensChange}
                className="slider-input"
              />
            </div>

          </div>
        )}
      </div>
    </div>
  );
}
