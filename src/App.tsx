import { useState, useEffect } from 'react';
import DocManager from './components/DocManager';
import ChatPanel from './components/ChatPanel';
import RagInspector from './components/RagInspector';
import { 
  Document, 
  Chunk, 
  SimilarityResult, 
  ChunkingOptions, 
  GenerationSettings,
  chunkDocument,
  indexChunksLocal,
  searchLocal,
  searchGeminiAPI,
  fetchGeminiEmbedding,
  generateRAGAnswer
} from './utils/ragEngine';

// Pre-loaded sample documents
const SAMPLE_DOCS = [
  {
    id: 'sample-1',
    title: 'Retrieval-Augmented Generation (RAG)',
    content: `Retrieval-Augmented Generation (RAG) is an architectural pattern that optimizes the output of a Large Language Model (LLM) by referencing an authoritative, external knowledge base before generating a response. 

RAG consists of three main phases:
1. Ingestion: Documents are processed, broken down into manageable pieces called "chunks", and converted into mathematical vectors (embeddings) using an embedding model. These embeddings are stored in a specialized Vector Database.
2. Retrieval: When a user asks a question, the query is converted into an embedding using the same model. The vector database performs a similarity search (often using Cosine Similarity) to find the most relevant document chunks.
3. Generation: The retrieved chunks are formatted as context and injected into the prompt along with the user's original query. The LLM receives this context-enriched prompt and generates a factually accurate response grounded in the retrieved documents.

RAG solved two major LLM limitations: hallucinations (generating false facts) and static knowledge (out-of-date training data). By bringing external data into the context window, RAG provides grounded, verifiable answers with source citations.`
  },
  {
    id: 'sample-2',
    title: 'Gemini Models & Capabilities',
    content: `Google Gemini is a family of highly capable, native multimodal generative AI models developed by Google. The family includes several key models optimized for different use cases:

- Gemini 2.5 Flash: The latest generation efficiency-optimized model. It offers extremely low latency, high throughput, and exceptional performance across coding, reasoning, and summarization tasks. It features a massive 1-million token context window.
- Gemini 1.5 Pro: A highly advanced model designed for complex analytical tasks, multi-turn reasoning, and cross-modal operations. It supports a revolutionary 2-million token context window, allowing users to upload entire codebases or hours of video.
- Gemini 1.5 Flash: A previous generation high-speed model suitable for cost-effective, high-volume production deployments.

All Gemini models are natively multimodal, meaning they were trained from the beginning on text, code, images, audio, and video simultaneously, allowing them to perform cross-modal tasks without relying on separate OCR or voice-to-text subsystems.`
  }
];

export default function App() {
  // --- State Variables ---
  const [documents, setDocuments] = useState<Document[]>([]);
  const [chunks, setChunks] = useState<Chunk[]>([]);
  const [activeDocId, setActiveDocId] = useState<string | null>(null);
  
  // Chunking parameters state
  const [chunkOptions, setChunkOptions] = useState<ChunkingOptions>({
    chunkSize: 400,
    chunkOverlap: 80,
    splitStrategy: 'character'
  });

  // Chat message history
  const [messages, setMessages] = useState<any[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);

  // Inspector statistics & payloads
  const [lastSearchQuery, setLastSearchQuery] = useState('');
  const [searchResults, setSearchResults] = useState<SimilarityResult[]>([]);
  const [lastSystemPrompt, setLastSystemPrompt] = useState('');
  const [lastUserPrompt, setLastUserPrompt] = useState('');

  // Indexing status for background embedding fetches
  const [indexingProgress, setIndexingProgress] = useState<{ current: number; total: number } | null>(null);
  const [indexingError, setIndexingError] = useState<string | null>(null);

  // Global settings loaded from localStorage where possible
  const [settings, setSettings] = useState<GenerationSettings>(() => {
    const savedKey = localStorage.getItem('gemini_rag_apikey') || '';
    const savedMode = localStorage.getItem('gemini_rag_mode') as 'api' | 'local' || 'local';
    const savedModel = localStorage.getItem('gemini_rag_model') || 'gemini-2.5-flash';
    
    return {
      mode: savedMode,
      apiKey: savedKey,
      model: savedModel,
      topK: 3,
      temperature: 0.3,
      maxTokens: 800
    };
  });

  // --- Persistent Storage Sync ---
  useEffect(() => {
    localStorage.setItem('gemini_rag_apikey', settings.apiKey);
    localStorage.setItem('gemini_rag_mode', settings.mode);
    localStorage.setItem('gemini_rag_model', settings.model);
  }, [settings.apiKey, settings.mode, settings.model]);

  // --- Initial Setup: Load Sample Documents ---
  useEffect(() => {
    const initialDocs: Document[] = [];
    let initialChunks: Chunk[] = [];

    SAMPLE_DOCS.forEach(sample => {
      const docChunks = chunkDocument(sample, chunkOptions);
      initialDocs.push({
        id: sample.id,
        title: sample.title,
        content: sample.content,
        chunksCount: docChunks.length,
        charCount: sample.content.length
      });
      initialChunks = [...initialChunks, ...docChunks];
    });

    setDocuments(initialDocs);
    
    // Index chunks locally with TF-IDF by default
    const localIndexed = indexChunksLocal(initialChunks);
    setChunks(localIndexed);
    setActiveDocId('sample-1');
  }, []);

  // --- Reactive Re-chunking & Re-indexing on Settings Changes ---
  const handleChunkSettingsChange = (newOptions: ChunkingOptions) => {
    setChunkOptions(newOptions);
    
    // Re-chunk all existing documents
    let newChunks: Chunk[] = [];
    const updatedDocs = documents.map(doc => {
      const docChunks = chunkDocument({ id: doc.id, title: doc.title, content: doc.content }, newOptions);
      newChunks = [...newChunks, ...docChunks];
      return {
        ...doc,
        chunksCount: docChunks.length
      };
    });

    setDocuments(updatedDocs);

    if (settings.mode === 'local') {
      const indexed = indexChunksLocal(newChunks);
      setChunks(indexed);
    } else {
      // In API mode, we reset chunks and trigger async API indexing
      setChunks(newChunks);
      triggerBackgroundEmbedding(newChunks, settings.apiKey);
    }
  };

  // --- Async Queue to Ingest API Embeddings ---
  const triggerBackgroundEmbedding = async (targetChunks: Chunk[], apiKey: string) => {
    if (!apiKey) {
      setIndexingError('API Key missing. Cannot fetch embeddings.');
      // Fallback remaining chunks to local search
      const indexed = indexChunksLocal(targetChunks);
      setChunks(indexed);
      return;
    }

    setIndexingError(null);
    const total = targetChunks.length;
    let completed = 0;
    setIndexingProgress({ current: 0, total });

    const updatedChunks = [...targetChunks];

    for (let i = 0; i < updatedChunks.length; i++) {
      const chunk = updatedChunks[i];
      
      // Skip if chunk already has a vector
      if (chunk.vector && chunk.vector.length > 0) {
        completed++;
        setIndexingProgress({ current: completed, total });
        continue;
      }

      try {
        const vector = await fetchGeminiEmbedding(chunk.text, apiKey);
        updatedChunks[i] = {
          ...chunk,
          vector
        };
        completed++;
        setIndexingProgress({ current: completed, total });
        
        // Batch set state occasionally to show live loading progress
        if (completed % 3 === 0 || completed === total) {
          setChunks([...updatedChunks]);
        }
      } catch (err: any) {
        console.error('Failed to embed chunk:', err);
        setIndexingError(`Failed to fetch embedding for chunk #${i+1}. Falling back to offline TF-IDF.`);
        
        // Fill the rest with TF-IDF vectors so search doesn't crash
        const fallbackIndexed = indexChunksLocal(updatedChunks);
        setChunks(fallbackIndexed);
        setIndexingProgress(null);
        return;
      }
    }

    setChunks(updatedChunks);
    setIndexingProgress(null);
  };

  // --- Document Add / Delete Actions ---
  const handleAddDocument = (title: string, content: string) => {
    const docId = `doc-${Date.now()}`;
    const newDocChunks = chunkDocument({ id: docId, title, content }, chunkOptions);

    const newDoc: Document = {
      id: docId,
      title,
      content,
      chunksCount: newDocChunks.length,
      charCount: content.length
    };

    const nextDocs = [...documents, newDoc];
    const nextChunks = [...chunks, ...newDocChunks];

    setDocuments(nextDocs);
    setActiveDocId(docId);

    if (settings.mode === 'local') {
      const indexed = indexChunksLocal(nextChunks);
      setChunks(indexed);
    } else {
      setChunks(nextChunks);
      triggerBackgroundEmbedding(nextChunks, settings.apiKey);
    }
  };

  const handleDeleteDocument = (docId: string) => {
    const nextDocs = documents.filter(d => d.id !== docId);
    const nextChunks = chunks.filter(c => c.docId !== docId);
    
    setDocuments(nextDocs);
    
    if (activeDocId === docId) {
      setActiveDocId(nextDocs[0]?.id || null);
    }

    if (settings.mode === 'local') {
      const indexed = indexChunksLocal(nextChunks);
      setChunks(indexed);
    } else {
      const indexed = indexChunksLocal(nextChunks); // clean fallback representation
      setChunks(indexed);
      // Re-trigger embedding for safety
      if (settings.apiKey) {
        triggerBackgroundEmbedding(nextChunks, settings.apiKey);
      }
    }
  };

  // --- Settings Controller Change Handler ---
  const handleSettingsChange = (newSettings: GenerationSettings) => {
    const prevMode = settings.mode;
    const prevKey = settings.apiKey;
    setSettings(newSettings);

    // If API mode is turned on, or API key changes, trigger background embedding
    if (
      (newSettings.mode === 'api' && prevMode === 'local') ||
      (newSettings.mode === 'api' && newSettings.apiKey !== prevKey)
    ) {
      triggerBackgroundEmbedding(chunks, newSettings.apiKey);
    } else if (newSettings.mode === 'local' && prevMode === 'api') {
      // Revert back to local TF-IDF vectors
      const indexed = indexChunksLocal(chunks);
      setChunks(indexed);
      setIndexingProgress(null);
      setIndexingError(null);
    }
  };

  // --- Message Sending Pipeline (RAG Query Execution) ---
  const handleSendMessage = async (text: string) => {
    if (isGenerating) return;

    // 1. Add user query to chat history
    const userMsg = {
      id: `msg-${Date.now()}-u`,
      role: 'user' as const,
      text,
      timestamp: new Date()
    };
    setMessages(prev => [...prev, userMsg]);
    setIsGenerating(true);
    setLastSearchQuery(text);

    try {
      let results: SimilarityResult[] = [];

      // 2. Perform Retrieval Phase
      if (settings.mode === 'local') {
        results = searchLocal(text, chunks);
      } else {
        // API Mode
        if (!settings.apiKey) {
          throw new Error('Gemini API key is required in API mode. Please set it in the configuration settings panel.');
        }

        // Verify that we have embeddings. If not, fallback to TF-IDF temporarily
        const hasEmbeddings = chunks.some(c => c.vector && c.vector.length > 50);
        if (!hasEmbeddings) {
          console.warn('No active vector embeddings found. Running TF-IDF search fallback.');
          results = searchLocal(text, chunks);
        } else {
          results = await searchGeminiAPI(text, chunks, settings.apiKey);
        }
      }

      setSearchResults(results);
      const topKChunks = results.slice(0, settings.topK).map(r => r.chunk);

      // 3. Generate Answer Phase
      const { answer, systemPrompt, userPrompt } = await generateRAGAnswer(text, topKChunks, settings);
      
      setLastSystemPrompt(systemPrompt);
      setLastUserPrompt(userPrompt);

      // 4. Append assistant response
      const assistantMsg = {
        id: `msg-${Date.now()}-a`,
        role: 'assistant' as const,
        text: answer,
        timestamp: new Date(),
        retrievedChunks: topKChunks
      };

      setMessages(prev => [...prev, assistantMsg]);
    } catch (err: any) {
      console.error(err);
      
      // Append error message to chat
      const errorMsg = {
        id: `msg-${Date.now()}-err`,
        role: 'assistant' as const,
        text: `### ❌ Generation Error\n\nFailed to process query: **${err.message || 'Unknown error'}**\n\n*Check your API key, internet connection, or toggle back to **Offline Simulator** mode.*`,
        timestamp: new Date()
      };
      setMessages(prev => [...prev, errorMsg]);
    } finally {
      setIsGenerating(false);
    }
  };

  const handleClearChat = () => {
    setMessages([]);
    setLastSearchQuery('');
    setSearchResults([]);
    setLastSystemPrompt('');
    setLastUserPrompt('');
  };

  return (
    <div id="rag-app-container" className="app-layout">
      {/* 1. DOCUMENT MANAGER SECTION (Left sidebar) */}
      <DocManager 
        documents={documents}
        chunks={chunks}
        activeDocId={activeDocId}
        chunkOptions={chunkOptions}
        onAddDocument={handleAddDocument}
        onDeleteDocument={handleDeleteDocument}
        onSetActiveDoc={setActiveDocId}
        onSettingsChange={handleChunkSettingsChange}
      />

      {/* BACKGROUND INDEXING STATUS */}
      {indexingProgress && (
        <div 
          id="rag-indexing-status"
          style={{
            position: 'fixed',
            bottom: '80px',
            left: '340px',
            zIndex: 90,
            background: 'var(--bg-secondary)',
            border: '1px solid var(--accent-cyan)',
            padding: '10px 16px',
            borderRadius: '8px',
            fontSize: '0.8rem',
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            boxShadow: 'var(--glow-cyan)'
          }}
        >
          <span className="dot" style={{ animation: 'bounce 1.4s infinite ease-in-out both' }}></span>
          <span>Indexing vector embeddings: {indexingProgress.current} / {indexingProgress.total}...</span>
        </div>
      )}

      {indexingError && (
        <div 
          style={{
            position: 'fixed',
            bottom: '80px',
            left: '340px',
            zIndex: 90,
            background: 'var(--bg-secondary)',
            border: '1px solid var(--color-error)',
            padding: '10px 16px',
            borderRadius: '8px',
            fontSize: '0.8rem',
            color: 'var(--color-error)',
            boxShadow: '0 0 10px rgba(255, 23, 68, 0.2)'
          }}
        >
          {indexingError}
        </div>
      )}

      {/* 2. CHAT PANEL INTERFACE (Center layout) */}
      <ChatPanel 
        messages={messages}
        isGenerating={isGenerating}
        activeMode={settings.mode}
        activeDocCount={documents.length}
        onSendMessage={handleSendMessage}
        onClearChat={handleClearChat}
      />

      {/* 3. INSPECTOR UTILITIES PANEL (Right layout) */}
      <RagInspector 
        lastSearchQuery={lastSearchQuery}
        searchResults={searchResults}
        lastSystemPrompt={lastSystemPrompt}
        lastUserPrompt={lastUserPrompt}
        settings={settings}
        onSettingsChange={handleSettingsChange}
      />
    </div>
  );
}
