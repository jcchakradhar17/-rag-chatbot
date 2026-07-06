export interface Document {
  id: string;
  title: string;
  content: string;
  chunksCount: number;
  charCount: number;
}

export interface Chunk {
  id: string;
  docId: string;
  docTitle: string;
  text: string;
  startIndex: number;
  endIndex: number;
  vector?: number[];
}

export interface SimilarityResult {
  chunk: Chunk;
  score: number;
}

export interface ChunkingOptions {
  chunkSize: number;
  chunkOverlap: number;
  splitStrategy: 'character' | 'word';
}

export interface GenerationSettings {
  mode: 'api' | 'local';
  apiKey: string;
  model: string;
  topK: number;
  temperature: number;
  maxTokens: number;
}

// ----------------------------------------------------
// 1. CHUNKING ENGINE
// ----------------------------------------------------

export function chunkDocument(doc: { id: string; title: string; content: string }, options: ChunkingOptions): Chunk[] {
  const { chunkSize, chunkOverlap, splitStrategy } = options;
  const content = doc.content;
  const chunks: Chunk[] = [];

  if (!content.trim()) return [];

  if (splitStrategy === 'character') {
    let start = 0;
    let index = 0;
    while (start < content.length) {
      let end = start + chunkSize;
      
      // If we are not at the end of the text, try to find a natural boundary (newline, period, space)
      if (end < content.length) {
        // Look back up to 20% of chunk size to find a natural split point
        const lookbackLimit = Math.floor(chunkSize * 0.2);
        const searchSub = content.slice(end - lookbackLimit, end + 10);
        
        let splitIndex = -1;
        // Check for double newline, single newline, period followed by space, then space
        const markers = ['\n\n', '\n', '. ', ' '];
        for (const marker of markers) {
          const idx = searchSub.lastIndexOf(marker);
          if (idx !== -1) {
            splitIndex = end - lookbackLimit + idx + marker.length;
            break;
          }
        }
        
        if (splitIndex !== -1 && splitIndex > start) {
          end = splitIndex;
        }
      } else {
        end = content.length;
      }

      const text = content.slice(start, end).trim();
      if (text.length > 0) {
        chunks.push({
          id: `${doc.id}-c-${index++}`,
          docId: doc.id,
          docTitle: doc.title,
          text,
          startIndex: start,
          endIndex: end,
        });
      }

      // Advance
      const step = end - start;
      const actualOverlap = Math.min(chunkOverlap, step - 1);
      start = end - Math.max(0, actualOverlap);
      
      // Safety condition to avoid infinite loop
      if (step <= 0 || start >= content.length) {
        break;
      }
    }
  } else {
    // Word-based chunking
    const words = content.split(/(\s+)/); // keep whitespace to reconstruct exactly
    const wordTokens: { word: string; textIndex: number }[] = [];
    
    let currentIndex = 0;
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if (w.trim()) {
        wordTokens.push({ word: w, textIndex: currentIndex });
      }
      currentIndex += w.length;
    }

    if (wordTokens.length === 0) return [];

    let startTokenIdx = 0;
    let index = 0;
    while (startTokenIdx < wordTokens.length) {
      const endTokenIdx = Math.min(startTokenIdx + chunkSize, wordTokens.length);
      const startTextIdx = wordTokens[startTokenIdx].textIndex;
      
      // Calculate end index in original string
      const lastToken = wordTokens[endTokenIdx - 1];
      const endTextIdx = lastToken.textIndex + lastToken.word.length;
      
      const text = content.slice(startTextIdx, endTextIdx).trim();
      chunks.push({
        id: `${doc.id}-c-${index++}`,
        docId: doc.id,
        docTitle: doc.title,
        text,
        startIndex: startTextIdx,
        endIndex: endTextIdx,
      });

      const actualOverlap = Math.min(chunkOverlap, chunkSize - 1);
      const step = chunkSize - actualOverlap;
      startTokenIdx += Math.max(1, step);
    }
  }

  return chunks;
}

// ----------------------------------------------------
// 2. OFFLINE RETRIEVAL (TF-IDF Vector Space Model)
// ----------------------------------------------------

interface Vocabulary {
  [word: string]: number; // word to dimension index
}

function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\w\s]/g, '') // strip punctuation
    .split(/\s+/)
    .filter(w => w.length > 2); // filter short words
}

export function indexChunksLocal(chunks: Chunk[]): Chunk[] {
  if (chunks.length === 0) return [];

  // Step A: Build Vocabulary and calculate DF (Document Frequency)
  const df: { [word: string]: number } = {};
  const chunkTokens = chunks.map(c => tokenize(c.text));
  
  chunkTokens.forEach(tokens => {
    const uniqueTokens = new Set(tokens);
    uniqueTokens.forEach(token => {
      df[token] = (df[token] || 0) + 1;
    });
  });

  const vocabularyList = Object.keys(df);
  const vocab: Vocabulary = {};
  vocabularyList.forEach((word, idx) => {
    vocab[word] = idx;
  });

  const N = chunks.length;

  // Step B: Build TF-IDF vector for each chunk
  return chunks.map((chunk, idx) => {
    const tokens = chunkTokens[idx];
    const vector = new Array(vocabularyList.length).fill(0);
    
    // Term Frequency
    const tf: { [word: string]: number } = {};
    tokens.forEach(t => {
      tf[t] = (tf[t] || 0) + 1;
    });

    // Compute weights
    Object.keys(tf).forEach(word => {
      if (word in vocab) {
        const dim = vocab[word];
        const tfVal = tf[word] / tokens.length; // normalized term frequency
        const idfVal = Math.log(1 + N / (df[word] || 1));
        vector[dim] = tfVal * idfVal;
      }
    });

    return {
      ...chunk,
      vector, // Attached TF-IDF vector
    };
  });
}

export function searchLocal(query: string, indexedChunks: Chunk[]): SimilarityResult[] {
  if (indexedChunks.length === 0 || !query.trim()) return [];

  // Step A: Tokenize query
  const queryTokens = tokenize(query);
  if (queryTokens.length === 0) {
    // If query has no valid tokens, return chunks with score 0
    return indexedChunks.slice(0, 5).map(chunk => ({ chunk, score: 0 }));
  }

  // Step B: Reconstruct vocabulary from chunks
  const df: { [word: string]: number } = {};
  const chunkTokens = indexedChunks.map(c => tokenize(c.text));
  
  chunkTokens.forEach(tokens => {
    const uniqueTokens = new Set(tokens);
    uniqueTokens.forEach(token => {
      df[token] = (df[token] || 0) + 1;
    });
  });

  const vocabularyList = Object.keys(df);
  const vocab: Vocabulary = {};
  vocabularyList.forEach((word, idx) => {
    vocab[word] = idx;
  });

  const N = indexedChunks.length;

  // Step C: Build query TF-IDF vector
  const queryVector = new Array(vocabularyList.length).fill(0);
  const queryTF: { [word: string]: number } = {};
  queryTokens.forEach(t => {
    queryTF[t] = (queryTF[t] || 0) + 1;
  });

  Object.keys(queryTF).forEach(word => {
    if (word in vocab) {
      const dim = vocab[word];
      const tfVal = queryTF[word] / queryTokens.length;
      const idfVal = Math.log(1 + N / (df[word] || 1));
      queryVector[dim] = tfVal * idfVal;
    }
  });

  // Step D: Calculate Cosine Similarity for each chunk
  const results: SimilarityResult[] = indexedChunks.map(chunk => {
    const chunkVector = chunk.vector || [];
    
    // Safety check in case chunks vector size does not match vocabulary
    if (chunkVector.length !== queryVector.length) {
      return { chunk, score: 0 };
    }

    let dotProduct = 0;
    let normQuery = 0;
    let normChunk = 0;

    for (let i = 0; i < queryVector.length; i++) {
      dotProduct += queryVector[i] * chunkVector[i];
      normQuery += queryVector[i] * queryVector[i];
      normChunk += chunkVector[i] * chunkVector[i];
    }

    const denom = Math.sqrt(normQuery) * Math.sqrt(normChunk);
    const score = denom > 0 ? dotProduct / denom : 0;

    return {
      chunk,
      score: Math.min(1.0, Math.max(0, score)), // clamp between 0 and 1
    };
  });

  // Sort by score descending
  return results.sort((a, b) => b.score - a.score);
}

// ----------------------------------------------------
// 3. GEMINI API CLIENT (REST API Calls)
// ----------------------------------------------------

export async function fetchGeminiEmbedding(text: string, apiKey: string): Promise<number[]> {
  const url = `https://generativelanguage.googleapis.com/v1beta/models/text-embedding-004:embedContent?key=${apiKey}`;
  
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: 'models/text-embedding-004',
      content: {
        parts: [{ text }],
      },
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Embedding request failed (${response.status}): ${errText}`);
  }

  const data = await response.json();
  if (data.embedding?.values) {
    return data.embedding.values;
  }
  throw new Error('Invalid embedding response format from Gemini API.');
}

export async function searchGeminiAPI(query: string, chunks: Chunk[], apiKey: string): Promise<SimilarityResult[]> {
  if (chunks.length === 0 || !query.trim()) return [];

  // 1. Embed query
  const queryVector = await fetchGeminiEmbedding(query, apiKey);

  // 2. Compute similarity for each chunk
  const results: SimilarityResult[] = chunks.map(chunk => {
    const chunkVector = chunk.vector;
    if (!chunkVector || chunkVector.length === 0) {
      return { chunk, score: 0 };
    }

    // Cosine similarity
    let dotProduct = 0;
    let normQuery = 0;
    let normChunk = 0;

    // Both vectors must be of same size (768 for text-embedding-004)
    const len = Math.min(queryVector.length, chunkVector.length);
    for (let i = 0; i < len; i++) {
      dotProduct += queryVector[i] * chunkVector[i];
      normQuery += queryVector[i] * queryVector[i];
      normChunk += chunkVector[i] * chunkVector[i];
    }

    const denom = Math.sqrt(normQuery) * Math.sqrt(normChunk);
    const score = denom > 0 ? dotProduct / denom : 0;

    return {
      chunk,
      score: (score + 1) / 2, // Map cosine similarity [-1, 1] to [0, 1] for visualization
    };
  });

  return results.sort((a, b) => b.score - a.score);
}

// ----------------------------------------------------
// 4. RAG PIPELINE GENERATION
// ----------------------------------------------------

export function constructPrompt(query: string, retrievedChunks: Chunk[]): { systemPrompt: string; userPrompt: string } {
  const contextText = retrievedChunks.map((c, i) => `[Source ${i + 1}] Document: ${c.docTitle}\nContent: ${c.text}`).join('\n\n---\n\n');

  const systemPrompt = `You are a helpful and knowledgeable AI Assistant with retrieval capabilities.
You are given a user query and a retrieved context containing text snippets from documents.
Your task is to answer the query as accurately as possible based on the retrieved context.

Guidelines:
- Support your claims with citations to the retrieved sources, using bracketed numbers, e.g. [1], [2], etc.
- If the answer cannot be found or inferred from the provided context, state clearly that the retrieved documents do not contain the answer, but try to give a polite general response if possible while warning the user that it is outside the provided context.
- Be structured, clear, and make good use of markdown (bullet points, bold text, headers, and code blocks where necessary).`;

  const userPrompt = `Retrieved Context Documents:
=========================================
${contextText || 'NO CONTEXT RETRIEVED.'}
=========================================

User Question: ${query}`;

  return { systemPrompt, userPrompt };
}

export async function generateRAGAnswer(
  query: string,
  retrievedChunks: Chunk[],
  settings: GenerationSettings
): Promise<{ answer: string; systemPrompt: string; userPrompt: string }> {
  const { systemPrompt, userPrompt } = constructPrompt(query, retrievedChunks);

  if (settings.mode === 'local') {
    // Simulated RAG Response
    return new Promise((resolve) => {
      setTimeout(() => {
        const simulatedAnswer = simulateResponse(query, retrievedChunks);
        resolve({
          answer: simulatedAnswer,
          systemPrompt,
          userPrompt,
        });
      }, 1500); // simulate network lag
    });
  }

  // Real Gemini API call
  const modelName = settings.model || 'gemini-1.5-flash';
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${modelName}:generateContent?key=${settings.apiKey}`;

  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      contents: [
        {
          role: 'user',
          parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }],
        },
      ],
      generationConfig: {
        temperature: settings.temperature,
        maxOutputTokens: settings.maxTokens,
      },
    }),
  });

  if (!response.ok) {
    const errText = await response.text();
    throw new Error(`Generation failed (${response.status}): ${errText}`);
  }

  const data = await response.json();
  if (data.candidates?.[0]?.content?.parts?.[0]?.text) {
    return {
      answer: data.candidates[0].content.parts[0].text,
      systemPrompt,
      userPrompt,
    };
  }

  throw new Error('Invalid generation response from Gemini API.');
}

// ----------------------------------------------------
// 5. LOCAL SIMULATOR GENERATION LOGIC
// ----------------------------------------------------

function simulateResponse(query: string, chunks: Chunk[]): string {
  if (chunks.length === 0) {
    return `### Offline Retrieval Summary

⚠️ **No retrieved documents found.**

I couldn't find any relevant chunks in the uploaded files that match your query: *"${query}"*.

**Suggestions:**
1. Try uploading a relevant document first.
2. Adjust your query to use words found in your document.
3. Make sure the document chunking size isn't too small.`;
  }

  const queryTerms = tokenize(query);
  
  // Synthesize a structured response by scanning the chunks for query term matches
  let keyFacts: string[] = [];
  
  chunks.forEach((c, idx) => {
    const sentences = c.text.split(/(?<=[.!?])\s+/);
    // Find sentences with word matches
    sentences.forEach(sentence => {
      const sentenceTerms = new Set(tokenize(sentence));
      const hasOverlap = queryTerms.some(t => sentenceTerms.has(t));
      if (hasOverlap && sentence.length > 15 && keyFacts.length < 5) {
        // clean up formatting and add citation
        keyFacts.push(`${sentence.trim()} **[Source ${idx + 1}]**`);
      }
    });
  });

  // If we couldn't find specific matching sentences, just take the first sentences of the top chunks
  if (keyFacts.length === 0) {
    chunks.slice(0, 3).forEach((c, idx) => {
      const firstSentence = c.text.split(/(?<=[.!?])\s+/)[0];
      if (firstSentence && firstSentence.length > 10) {
        keyFacts.push(`${firstSentence.trim()} **[Source ${idx + 1}]**`);
      }
    });
  }

  const sourceListMarkdown = chunks
    .map((c, i) => `- **[Source ${i + 1}]** *${c.docTitle}* (similarity match)`)
    .join('\n');

  return `### ⚡ Local RAG Offline Simulation

Based on the **${chunks.length}** retrieved document segment(s), here is what I found:

${keyFacts.map(fact => `- ${fact}`).join('\n')}

---

#### 🔍 Retained Context Details
The retrieval engine scanned your documents and extracted these sources to formulate this local answer:
${sourceListMarkdown}

> 💡 *Note: To generate fully autonomous AI responses, enter your **Gemini API Key** in the configuration panel on the right.*`;
}
