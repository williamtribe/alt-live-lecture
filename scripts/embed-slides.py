#!/usr/bin/env python3
"""
Generate embeddings for each slide using local models
Creates a searchable vector database for semantic search
"""

import os
import sys
import json
import pickle
from pathlib import Path
import numpy as np

try:
    from sentence_transformers import SentenceTransformer
    import faiss
except ImportError:
    print("❌ Required packages not installed!")
    print("\nInstall with:")
    print("  pip install sentence-transformers faiss-cpu numpy")
    sys.exit(1)

class Colors:
    HEADER = '\033[95m'
    BLUE = '\033[94m'
    CYAN = '\033[96m'
    GREEN = '\033[92m'
    YELLOW = '\033[93m'
    RED = '\033[91m'
    ENDC = '\033[0m'
    BOLD = '\033[1m'

class SlideEmbedder:
    def __init__(self, model_name='all-MiniLM-L6-v2'):
        """
        Initialize with a local embedding model
        
        Popular models:
        - all-MiniLM-L6-v2: Fast, 384 dims (default)
        - all-mpnet-base-v2: Better quality, 768 dims
        - paraphrase-multilingual-MiniLM-L12-v2: Multilingual support
        """
        print(f"{Colors.CYAN}Loading embedding model: {model_name}{Colors.ENDC}")
        self.model = SentenceTransformer(model_name)
        self.dimension = self.model.get_sentence_embedding_dimension()
        print(f"{Colors.GREEN}✓ Model loaded (dimension: {self.dimension}){Colors.ENDC}\n")
    
    def load_slides_and_content(self, transcript_path):
        """Load slide markers and extract content for each slide"""
        slides_file = transcript_path.with_suffix('.slides.json')
        
        if not slides_file.exists():
            print(f"{Colors.RED}No slide markers found: {slides_file}{Colors.ENDC}")
            return None
        
        # Load slide markers
        with open(slides_file, 'r', encoding='utf-8') as f:
            data = json.load(f)
        
        slides = data.get('slides', [])
        if not slides:
            print(f"{Colors.RED}No slides in markers file{Colors.ENDC}")
            return None
        
        # Load transcript
        with open(transcript_path, 'r', encoding='utf-8') as f:
            lines = f.readlines()
        
        # Extract content for each slide
        slide_contents = []
        
        for i, slide in enumerate(slides):
            start_line = slide['line']
            end_line = slides[i + 1]['line'] if i + 1 < len(slides) else len(lines)
            
            # Extract and clean lines
            content_lines = []
            for line in lines[start_line:end_line]:
                line = line.strip()
                # Skip metadata
                if line and not line.startswith('#') and not line.startswith('['):
                    content_lines.append(line)
            
            content = ' '.join(content_lines)
            
            slide_contents.append({
                'slide_num': slide['slide'],
                'timestamp': slide['timestamp'],
                'content': content,
                'line_range': (start_line, end_line),
                'course': data.get('course'),
                'lecture': data.get('lecture')
            })
        
        return slide_contents
    
    def create_embeddings(self, slide_contents):
        """Generate embeddings for all slides"""
        print(f"{Colors.CYAN}Generating embeddings for {len(slide_contents)} slides...{Colors.ENDC}")
        
        texts = [s['content'] for s in slide_contents]
        embeddings = self.model.encode(texts, show_progress_bar=True)
        
        print(f"{Colors.GREEN}✓ Embeddings generated{Colors.ENDC}\n")
        
        return embeddings
    
    def build_faiss_index(self, embeddings):
        """Build FAISS index for fast similarity search"""
        # Use L2 distance (could also use inner product)
        index = faiss.IndexFlatL2(self.dimension)
        index.add(embeddings.astype('float32'))
        
        return index
    
    def save_index(self, transcript_path, index, slide_contents, embeddings):
        """Save FAISS index and metadata"""
        base_path = transcript_path.parent
        index_name = transcript_path.stem
        
        # Create embeddings directory
        embed_dir = base_path / '.embeddings'
        embed_dir.mkdir(exist_ok=True)
        
        # Save FAISS index
        index_file = embed_dir / f'{index_name}.index'
        faiss.write_index(index, str(index_file))
        
        # Save metadata (slide contents without embeddings to save space)
        metadata_file = embed_dir / f'{index_name}.meta.json'
        with open(metadata_file, 'w', encoding='utf-8') as f:
            json.dump(slide_contents, f, indent=2, ensure_ascii=False)
        
        # Optionally save raw embeddings for debugging
        embeddings_file = embed_dir / f'{index_name}.embeddings.npy'
        np.save(embeddings_file, embeddings)
        
        print(f"{Colors.GREEN}✓ Saved to:{Colors.ENDC}")
        print(f"  Index: {index_file}")
        print(f"  Metadata: {metadata_file}")
        print(f"  Embeddings: {embeddings_file}\n")
        
        return embed_dir
    
    def process_transcript(self, transcript_path):
        """Full pipeline: load slides, generate embeddings, build index"""
        print(f"{Colors.BOLD}{Colors.HEADER}📚 Embedding Slides{Colors.ENDC}")
        print(f"{Colors.BLUE}Transcript: {transcript_path}{Colors.ENDC}\n")
        
        # Load slides and content
        slide_contents = self.load_slides_and_content(transcript_path)
        if not slide_contents:
            return False
        
        print(f"{Colors.GREEN}✓ Loaded {len(slide_contents)} slides{Colors.ENDC}")
        
        # Show slide summary
        for s in slide_contents:
            preview = s['content'][:60] + '...' if len(s['content']) > 60 else s['content']
            print(f"  Slide {s['slide_num']}: {preview}")
        print()
        
        # Generate embeddings
        embeddings = self.create_embeddings(slide_contents)
        
        # Build FAISS index
        print(f"{Colors.CYAN}Building FAISS index...{Colors.ENDC}")
        index = self.build_faiss_index(embeddings)
        print(f"{Colors.GREEN}✓ Index built ({index.ntotal} vectors){Colors.ENDC}\n")
        
        # Save everything
        self.save_index(transcript_path, index, slide_contents, embeddings)
        
        print(f"{Colors.BOLD}{Colors.GREEN}✓ Complete!{Colors.ENDC}")
        print(f"\nYou can now use:")
        print(f"  python3 scripts/search-slides.py 'your query here'")
        
        return True

def get_current_transcript():
    """Get the current transcript path"""
    base_path = Path.home() / '.local/share/alt-live-lecture'
    current_file = base_path / 'current.txt'
    
    if current_file.exists():
        return current_file.resolve()
    
    return None

def main():
    # Parse arguments
    if len(sys.argv) > 1:
        transcript_path = Path(sys.argv[1])
    else:
        transcript_path = get_current_transcript()
    
    if not transcript_path or not transcript_path.exists():
        print(f"{Colors.RED}❌ No transcript found{Colors.ENDC}")
        print(f"\nUsage:")
        print(f"  {sys.argv[0]} [transcript_file]")
        print(f"\nOr run without arguments to use current transcript")
        sys.exit(1)
    
    # Optional: custom model
    model_name = 'all-MiniLM-L6-v2'  # default
    if len(sys.argv) > 2:
        model_name = sys.argv[2]
    
    # Process
    embedder = SlideEmbedder(model_name=model_name)
    embedder.process_transcript(transcript_path)

if __name__ == '__main__':
    main()
