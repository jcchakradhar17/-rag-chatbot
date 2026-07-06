import React, { useState, useRef, useEffect } from 'react';
import { 
  Send, 
  Bot, 
  User, 
  ChevronDown, 
  ChevronUp, 
  Trash2, 
  Sparkles,
  Layers
} from 'lucide-react';
import { Chunk } from '../utils/ragEngine';

interface Message {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  timestamp: Date;
  retrievedChunks?: Chunk[];
}

interface ChatPanelProps {
  messages: Message[];
  isGenerating: boolean;
  activeMode: 'api' | 'local';
  activeDocCount: number;
  onSendMessage: (text: string) => void;
  onClearChat: () => void;
}

// ----------------------------------------------------
// A SECURE AND RESILIENT REGEX-BASED MARKDOWN PARSER
// ----------------------------------------------------
function formatMarkdown(text: string): { __html: string } {
  if (!text) return { __html: '' };

  let html = text;

  // 1. Escape basic HTML entities to prevent raw HTML injections
  html = html
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

  // 2. Code Blocks: ```code```
  html = html.replace(/```([\s\S]*?)```/g, (_, code) => {
    return `<pre><code>${code.trim()}</code></pre>`;
  });

  // 3. Inline Code: `code`
  html = html.replace(/`([^`]+)`/g, '<code>$1</code>');

  // 4. Bold: **text**
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');

  // 5. Headings: ### Title or ## Title
  html = html.replace(/^### (.*?)$/gm, '<h3>$1</h3>');
  html = html.replace(/^## (.*?)$/gm, '<h2>$1</h2>');
  html = html.replace(/^# (.*?)$/gm, '<h1>$1</h1>');

  // 6. Bullets: - Item
  html = html.replace(/^-\s+(.*?)$/gm, '<li>$1</li>');
  
  // Wrap list items in <ul>. We look for consecutive <li> tags
  html = html.replace(/(<li>.*<\/li>)/gs, '<ul>$1</ul>');

  // 7. Paragraphs: double newline
  html = html.split(/\n\n+/).map(p => {
    if (p.trim().startsWith('<h') || p.trim().startsWith('<pre') || p.trim().startsWith('<ul') || p.trim().startsWith('<li>')) {
      return p;
    }
    return `<p>${p.replace(/\n/g, '<br/>')}</p>`;
  }).join('');

  // 8. Citations: [Source X] or [X]
  html = html.replace(/\[Source\s+(\d+)\]/gi, '<span class="citation-badge" style="background: rgba(0, 229, 255, 0.15); color: var(--accent-cyan); padding: 1px 5px; border-radius: 4px; font-weight: 600; font-size: 0.8rem;">[$1]</span>');
  html = html.replace(/\[(\d+)\]/g, '<span class="citation-badge" style="background: rgba(0, 229, 255, 0.15); color: var(--accent-cyan); padding: 1px 5px; border-radius: 4px; font-weight: 600; font-size: 0.8rem;">[$1]</span>');

  return { __html: html };
}

export default function ChatPanel({
  messages,
  isGenerating,
  activeMode,
  activeDocCount,
  onSendMessage,
  onClearChat,
}: ChatPanelProps) {
  const [inputText, setInputText] = useState('');
  const [expandedSources, setExpandedSources] = useState<{ [msgId: string]: boolean }>({});
  const [activeChunkModal, setActiveChunkModal] = useState<Chunk | null>(null);
  const chatEndRef = useRef<HTMLDivElement>(null);

  // Auto-scroll to bottom of chat
  useEffect(() => {
    chatEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, isGenerating]);

  const handleSend = () => {
    if (!inputText.trim() || isGenerating) return;
    onSendMessage(inputText.trim());
    setInputText('');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  const toggleSources = (msgId: string) => {
    setExpandedSources(prev => ({
      ...prev,
      [msgId]: !prev[msgId]
    }));
  };

  const selectSuggestion = (text: string) => {
    if (isGenerating) return;
    onSendMessage(text);
  };

  const samplePrompts = [
    "What is the primary topic of the indexed documents?",
    "Summarize the key facts found in the retrieved context.",
    "Detail the most important methodologies or lists mentioned.",
    "Explain any definitions or vocabulary terms in the text."
  ];

  return (
    <div className="chat-container">
      {/* CHAT HEADER */}
      <div className="chat-header">
        <div className="flex-row align-center" style={{ gap: '10px' }}>
          <Bot size={22} style={{ color: 'var(--accent-blue)' }} />
          <div>
            <h2 style={{ fontSize: '1rem', fontWeight: 600 }}>RAG Playground Chat</h2>
            <p style={{ fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
              {activeDocCount === 0 ? 'No documents indexed' : `${activeDocCount} document(s) indexed`}
            </p>
          </div>
        </div>

        <div className="flex-row align-center" style={{ gap: '12px' }}>
          {/* Status Badge */}
          <div 
            id="chat-status-badge"
            className={`status-badge ${activeMode === 'api' ? 'success' : 'warning'}`}
          >
            <span style={{
              width: '6px',
              height: '6px',
              borderRadius: '50%',
              backgroundColor: activeMode === 'api' ? 'var(--color-success)' : 'var(--color-warning)'
            }}></span>
            {activeMode === 'api' ? 'Gemini API Mode' : 'Local Simulation'}
          </div>

          {messages.length > 0 && (
            <button 
              id="chat-clear-btn"
              className="btn btn-secondary" 
              onClick={onClearChat}
              style={{ padding: '6px 10px', fontSize: '0.8rem', display: 'flex', alignItems: 'center', gap: '6px' }}
              title="Clear Conversation"
            >
              <Trash2 size={14} />
              Clear
            </button>
          )}
        </div>
      </div>

      {/* CHAT HISTORY */}
      <div className="chat-history">
        {messages.length === 0 ? (
          <div className="empty-chat-container">
            <div className="empty-chat-icon">
              <Sparkles size={28} />
            </div>
            <h1 className="empty-chat-title">Welcome to RAG Playground!</h1>
            <p className="empty-chat-desc">
              Upload a document on the left sidebar, custom chunk your content, and ask queries. Your retrieval results and similarity scores will populate in real-time.
            </p>

            <div className="prompt-suggestions">
              {samplePrompts.map((prompt, idx) => (
                <button
                  key={idx}
                  id={`suggestion-card-${idx}`}
                  className="suggestion-card"
                  onClick={() => selectSuggestion(prompt)}
                  disabled={activeDocCount === 0}
                  style={{ opacity: activeDocCount === 0 ? 0.6 : 1, cursor: activeDocCount === 0 ? 'not-allowed' : 'pointer' }}
                >
                  <span style={{ color: 'var(--accent-cyan)', display: 'block', fontWeight: 600, fontSize: '0.75rem', marginBottom: '4px' }}>
                    Suggestion {idx + 1}
                  </span>
                  {prompt}
                </button>
              ))}
            </div>
            {activeDocCount === 0 && (
              <p style={{ fontSize: '0.75rem', color: 'var(--color-warning)', marginTop: '8px' }}>
                ⚠️ Please upload a document first to activate prompt suggestions.
              </p>
            )}
          </div>
        ) : (
          messages.map(msg => (
            <div key={msg.id} className={`message-row ${msg.role}`}>
              <div className="avatar">
                {msg.role === 'user' ? <User size={18} /> : <Bot size={18} />}
              </div>
              <div className="bubble">
                <div 
                  className="message-markdown" 
                  dangerouslySetInnerHTML={formatMarkdown(msg.text)} 
                />

                {/* Retrieved Sources Section */}
                {msg.role === 'assistant' && msg.retrievedChunks && msg.retrievedChunks.length > 0 && (
                  <div style={{ marginTop: '12px' }}>
                    <button 
                      id={`sources-toggle-${msg.id}`}
                      className="sources-toggle"
                      onClick={() => toggleSources(msg.id)}
                    >
                      {expandedSources[msg.id] ? (
                        <>Hide retrieved sources <ChevronUp size={12} /></>
                      ) : (
                        <>Show retrieved sources ({msg.retrievedChunks.length}) <ChevronDown size={12} /></>
                      )}
                    </button>

                    {expandedSources[msg.id] && (
                      <div className="sources-list">
                        {msg.retrievedChunks.map((chunk, idx) => (
                          <div 
                            key={chunk.id} 
                            className="source-card"
                            onClick={() => setActiveChunkModal(chunk)}
                            style={{ cursor: 'pointer' }}
                          >
                            <div className="source-card-header">
                              <span className="source-card-title">[{idx + 1}] {chunk.docTitle}</span>
                              <span className="source-card-score">
                                {chunk.vector ? 'match' : 'TF-IDF'}
                              </span>
                            </div>
                            <div className="source-card-body">
                              {chunk.text}
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          ))
        )}

        {/* TYPING STATE */}
        {isGenerating && (
          <div className="message-row assistant">
            <div className="avatar">
              <Bot size={18} />
            </div>
            <div className="bubble flex-column" style={{ background: 'rgba(16, 22, 37, 0.8)', border: '1px solid var(--border-color)', width: 'auto' }}>
              <div className="typing-indicator">
                <div className="dot"></div>
                <div className="dot"></div>
                <div className="dot"></div>
              </div>
            </div>
          </div>
        )}

        <div ref={chatEndRef} />
      </div>

      {/* INPUT AREA */}
      <div className="chat-input-area">
        <div className="chat-input-wrapper">
          <textarea
            id="chat-input-textarea"
            className="chat-textarea"
            placeholder={activeDocCount === 0 ? "Upload documents first to start chatting..." : "Ask a question about your documents..."}
            value={inputText}
            onChange={(e) => setInputText(e.target.value)}
            onKeyDown={handleKeyDown}
            disabled={activeDocCount === 0 || isGenerating}
            rows={1}
          />
          <button
            id="chat-send-btn"
            className="btn btn-primary"
            onClick={handleSend}
            disabled={!inputText.trim() || isGenerating || activeDocCount === 0}
            style={{ 
              height: '46px', 
              width: '46px', 
              padding: '0', 
              borderRadius: '12px',
              opacity: (!inputText.trim() || isGenerating || activeDocCount === 0) ? 0.5 : 1,
              cursor: (!inputText.trim() || isGenerating || activeDocCount === 0) ? 'not-allowed' : 'pointer'
            }}
            title="Send Message"
          >
            <Send size={18} />
          </button>
        </div>
      </div>

      {/* DETAILED SOURCE POPUP MODAL */}
      {activeChunkModal && (
        <div style={{
          position: 'fixed',
          top: 0,
          left: 0,
          width: '100vw',
          height: '100vh',
          background: 'rgba(0, 0, 0, 0.75)',
          backdropFilter: 'blur(4px)',
          zIndex: 1100,
          display: 'flex',
          justifyContent: 'center',
          alignItems: 'center',
          animation: 'fadeIn 0.2s ease',
        }} onClick={() => setActiveChunkModal(null)}>
          <div 
            className="glass-panel flex-column" 
            style={{
              width: '85%',
              maxWidth: '540px',
              padding: '24px',
              zIndex: 1101,
              gap: '12px',
            }}
            onClick={e => e.stopPropagation()}
          >
            <div className="flex-row justify-between align-center" style={{ borderBottom: '1px solid var(--border-color)', paddingBottom: '12px' }}>
              <div className="flex-row align-center" style={{ gap: '8px' }}>
                <Layers size={18} style={{ color: 'var(--accent-cyan)' }} />
                <h2 style={{ fontSize: '1.05rem' }}>Source Segment Detail</h2>
              </div>
              <button 
                className="btn btn-secondary" 
                onClick={() => setActiveChunkModal(null)}
                style={{ padding: '4px 8px', fontSize: '0.75rem' }}
              >
                Close
              </button>
            </div>
            
            <div className="flex-column" style={{ gap: '4px' }}>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>DOCUMENT</span>
              <strong style={{ fontSize: '0.9rem', color: 'var(--text-primary)' }}>{activeChunkModal.docTitle}</strong>
            </div>

            <div className="flex-column" style={{ gap: '4px' }}>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>SPAN RANGE</span>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-secondary)', fontFamily: 'var(--font-mono)' }}>
                character indices: {activeChunkModal.startIndex} - {activeChunkModal.endIndex}
              </span>
            </div>

            <div className="flex-column" style={{ gap: '6px' }}>
              <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>RAW TEXT CONTENT</span>
              <div style={{
                background: 'rgba(0, 0, 0, 0.4)',
                border: '1px solid var(--border-color)',
                borderRadius: '6px',
                padding: '12px',
                fontSize: '0.85rem',
                lineHeight: '1.5',
                color: 'var(--text-primary)',
                maxHeight: '200px',
                overflowY: 'auto',
                whiteSpace: 'pre-wrap'
              }}>
                {activeChunkModal.text}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
