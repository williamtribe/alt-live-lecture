#!/usr/bin/env python3
"""
Semantic search across lecture slides using local embeddings
Finds most relevant slides for a given query
"""

import os
import sys
import json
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

class SlideSearcher:
    def __init__(self, transcript_path, model_name='all-MiniLM-L6-v2'):
        self.transcript_path = transcript_path
        self.model_name = model_name
        
        # Load model
        print(f"{Colors.CYAN}Loading model...{Colors.ENDC}", end=' ', flush=True)
        self.model = SentenceTransformer(model_name)
        print(f"{Colors.GREEN}✓{Colors.ENDC}")
        
        # Load index and metadata
        self.load_index()
    
    def load_index(self):
        """Load FAISS index and metadata"""
        base_path = self.transcript_path.parent
        index_name = self.transcript_path.stem
        embed_dir = base_path / '.embeddings'
        
        index_file = embed_dir / f'{index_name}.index'
        metadata_file = embed_dir / f'{index_name}.meta.json'
        
        if not index_file.exists() or not metadata_file.exists():
            print(f"\n{Colors.RED}❌ Embeddings not found!{Colors.ENDC}")
            print(f"\nGenerate embeddings first:")
            print(f"  python3 scripts/embed-slides.py {self.transcript_path}")
            sys.exit(1)
        
        # Load FAISS index
        print(f"{Colors.CYAN}Loading index...{Colors.ENDC}", end=' ', flush=True)
        self.index = faiss.read_index(str(index_file))
        print(f"{Colors.GREEN}✓{Colors.ENDC}")
        
        # Load metadata
        with open(metadata_file, 'r', encoding='utf-8') as f:
            self.slide_metadata = json.load(f)
        
        print(f"{Colors.GREEN}✓ Loaded {len(self.slide_metadata)} slides{Colors.ENDC}\n")
    
    def search(self, query, top_k=3):
        """Search for most relevant slides"""
        # Encode query
        query_embedding = self.model.encode([query])
        
        # Search in FAISS
        distances, indices = self.index.search(query_embedding.astype('float32'), top_k)
        
        # Prepare results
        results = []
        for i, (dist, idx) in enumerate(zip(distances[0], indices[0])):
            if idx < len(self.slide_metadata):
                result = self.slide_metadata[idx].copy()
                result['distance'] = float(dist)
                result['rank'] = i + 1
                results.append(result)
        
        return results
    
    def print_results(self, query, results):
        """Pretty print search results"""
        print(f"{Colors.BOLD}{Colors.HEADER}🔍 Search Results{Colors.ENDC}")
        print(f"{Colors.CYAN}Query: \"{query}\"{Colors.ENDC}\n")
        
        for result in results:
            print(f"{Colors.BOLD}{Colors.GREEN}#{result['rank']} Slide {result['slide_num']}{Colors.ENDC} "
                  f"{Colors.YELLOW}(distance: {result['distance']:.4f}){Colors.ENDC}")
            print(f"{Colors.BLUE}Course: {result['course']}, Lecture: {result['lecture']}{Colors.ENDC}")
            print(f"{Colors.CYAN}Timestamp: {result['timestamp']}{Colors.ENDC}")
            
            # Content preview
            content = result['content']
            preview_length = 300
            if len(content) > preview_length:
                content = content[:preview_length] + '...'
            
            print(f"\n{content}\n")
            print("─" * 80 + "\n")
    
    def export_for_llm(self, results):
        """Export results in a format suitable for LLM context"""
        context = []
        for result in results:
            context.append({
                'slide': result['slide_num'],
                'course': result['course'],
                'lecture': result['lecture'],
                'content': result['content']
            })
        return context

def get_current_transcript():
    """Get the current transcript path"""
    base_path = Path.home() / '.local/share/alt-live-lecture'
    current_file = base_path / 'current.txt'
    
    if current_file.exists():
        return current_file.resolve()
    
    return None

def list_available_lectures():
    """List all lectures with embeddings"""
    base_path = Path.home() / '.local/share/alt-live-lecture/transcripts'
    
    if not base_path.exists():
        return []
    
    lectures = []
    for course_dir in base_path.iterdir():
        if not course_dir.is_dir():
            continue
        
        embed_dir = course_dir / '.embeddings'
        if not embed_dir.exists():
            continue
        
        # Find all .meta.json files
        for meta_file in embed_dir.glob('*.meta.json'):
            index_name = meta_file.stem.replace('.meta', '')
            transcript_file = course_dir / f'{index_name}.txt'
            
            if transcript_file.exists():
                lectures.append({
                    'course': course_dir.name,
                    'file': transcript_file,
                    'name': index_name
                })
    
    return lectures

def main():
    if len(sys.argv) < 2:
        print(f"{Colors.YELLOW}Usage:{Colors.ENDC}")
        print(f"  {sys.argv[0]} 'your search query' [transcript_file] [top_k]")
        print(f"  {sys.argv[0]} --list  # List available lectures with embeddings")
        print(f"\nExamples:")
        print(f"  {sys.argv[0]} 'simplex method'")
        print(f"  {sys.argv[0]} 'optimization algorithm' ~/.local/share/.../2026-03-24-4-1.txt 5")
        sys.exit(1)
    
    # List mode
    if sys.argv[1] == '--list':
        lectures = list_available_lectures()
        if not lectures:
            print(f"{Colors.YELLOW}No embeddings found. Generate some first:{Colors.ENDC}")
            print(f"  python3 scripts/embed-slides.py")
        else:
            print(f"\n{Colors.BOLD}Lectures with embeddings:{Colors.ENDC}\n")
            for lec in lectures:
                print(f"  {Colors.GREEN}{lec['course']}/{lec['name']}{Colors.ENDC}")
                print(f"    {lec['file']}")
            print()
        return
    
    query = sys.argv[1]
    
    # Get transcript path
    if len(sys.argv) > 2:
        transcript_path = Path(sys.argv[2])
    else:
        transcript_path = get_current_transcript()
    
    if not transcript_path or not transcript_path.exists():
        print(f"{Colors.RED}❌ No transcript found{Colors.ENDC}")
        sys.exit(1)
    
    # Get top_k
    top_k = 3
    if len(sys.argv) > 3:
        try:
            top_k = int(sys.argv[3])
        except ValueError:
            pass
    
    # Search
    searcher = SlideSearcher(transcript_path)
    results = searcher.search(query, top_k=top_k)
    searcher.print_results(query, results)
    
    # Option to export for LLM
    print(f"\n{Colors.CYAN}💡 Tip: Use this context with OpenCode:{Colors.ENDC}")
    print(f"Copy the results above and ask OpenCode to analyze or summarize them.")

if __name__ == '__main__':
    main()
