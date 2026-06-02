#!/usr/bin/env python3
"""
Real-time lecture summarizer using OpenAI API
Monitors the current lecture transcription and provides summaries every 5-10 sentences
"""

import os
import sys
import time
import re
import json
from pathlib import Path
from openai import OpenAI

# ANSI colors for terminal output
class Colors:
    HEADER = '\033[95m'
    BLUE = '\033[94m'
    CYAN = '\033[96m'
    GREEN = '\033[92m'
    YELLOW = '\033[93m'
    RED = '\033[91m'
    ENDC = '\033[0m'
    BOLD = '\033[1m'
    UNDERLINE = '\033[4m'

class RealtimeSummarizer:
    def __init__(self, sentences_per_summary=7):
        self.client = OpenAI(api_key=os.getenv('OPENAI_API_KEY'))
        self.sentences_per_summary = sentences_per_summary
        self.base_path = Path.home() / '.local/share/alt-live-lecture'
        self.current_file = self.base_path / 'current.txt'
        self.buffer = []
        self.context = []  # Keep last 3 summaries for context
        self.last_position = 0
        self.slides = []  # Slide markers
        self.current_slide = None
        
    def get_current_transcript_path(self):
        """Get the path to the currently recording transcript"""
        if self.current_file.exists():
            # current.txt is a symlink to the actual file
            return self.current_file.resolve()
        
        # Fallback: find the most recent transcript
        transcripts_dir = self.base_path / 'transcripts'
        if not transcripts_dir.exists():
            return None
            
        all_files = []
        for course_dir in transcripts_dir.iterdir():
            if course_dir.is_dir():
                all_files.extend(course_dir.glob('*.txt'))
        
        if not all_files:
            return None
            
        return max(all_files, key=lambda p: p.stat().st_mtime)
    
    def load_slides(self, transcript_path):
        """Load slide markers for the current transcript"""
        slides_file = transcript_path.with_suffix('.slides.json')
        if not slides_file.exists():
            return []
        
        try:
            with open(slides_file, 'r', encoding='utf-8') as f:
                data = json.load(f)
                return data.get('slides', [])
        except:
            return []
    
    def get_current_slide_number(self, line_number):
        """Determine which slide we're currently on based on line number"""
        if not self.slides:
            return None
        
        current_slide = None
        for slide in self.slides:
            if line_number >= slide['line']:
                current_slide = slide['slide']
            else:
                break
        
        return current_slide
    
    def clean_line(self, line):
        """Remove ANSI codes and metadata from transcript lines"""
        # Remove ANSI escape codes
        line = re.sub(r'\x1b\[[0-9;]*[a-zA-Z]', '', line)
        line = re.sub(r'\[2K', '', line)
        
        # Skip metadata lines
        if line.startswith('#') or line.startswith('[') and ']' in line and not any(c.isalpha() for c in line.split(']')[0]):
            return None
        
        line = line.strip()
        return line if line else None
    
    def split_sentences(self, text):
        """Split text into sentences"""
        # Simple sentence splitting (can be improved)
        sentences = re.split(r'(?<=[.!?])\s+', text)
        return [s.strip() for s in sentences if s.strip()]
    
    def summarize_batch(self, sentences):
        """Summarize a batch of sentences using OpenAI"""
        text = ' '.join(sentences)
        
        # Build context from previous summaries
        context_text = ""
        if self.context:
            context_text = "\n\nPrevious context:\n" + "\n".join(f"- {s}" for s in self.context[-3:])
        
        try:
            response = self.client.chat.completions.create(
                model="gpt-4o-mini",
                messages=[
                    {
                        "role": "system",
                        "content": "You are a helpful teaching assistant. Summarize lecture content concisely in 1-2 sentences, focusing on key concepts and main points. Keep it clear and brief."
                    },
                    {
                        "role": "user",
                        "content": f"Summarize this lecture segment:{context_text}\n\nNew content:\n{text}"
                    }
                ],
                temperature=0.3,
                max_tokens=150
            )
            
            summary = response.choices[0].message.content.strip()
            self.context.append(summary)
            
            # Keep only last 3 summaries for context
            if len(self.context) > 3:
                self.context.pop(0)
            
            return summary
            
        except Exception as e:
            return f"Error generating summary: {e}"
    
    def print_separator(self):
        """Print a visual separator"""
        print(f"\n{Colors.CYAN}{'─' * 80}{Colors.ENDC}")
    
    def print_summary(self, summary, batch_num):
        """Print the summary with nice formatting"""
        self.print_separator()
        slide_info = ""
        if self.current_slide:
            slide_info = f" {Colors.BLUE}[Slide {self.current_slide}]{Colors.ENDC}"
        print(f"{Colors.BOLD}{Colors.GREEN}📝 Summary #{batch_num}{slide_info}{Colors.ENDC}")
        print(f"{Colors.YELLOW}{summary}{Colors.ENDC}")
        self.print_separator()
    
    def tail_file(self, filepath):
        """Tail a file like 'tail -f' and yield new lines"""
        with open(filepath, 'r', encoding='utf-8') as f:
            # Skip to last read position
            f.seek(self.last_position)
            
            while True:
                line = f.readline()
                if line:
                    self.last_position = f.tell()
                    yield line
                else:
                    time.sleep(0.5)  # Wait for new content
    
    def run(self):
        """Main loop"""
        print(f"{Colors.BOLD}{Colors.HEADER}🎓 Real-time Lecture Summarizer{Colors.ENDC}")
        print(f"{Colors.BLUE}Summarizing every {self.sentences_per_summary} sentences{Colors.ENDC}\n")
        
        # Find current transcript
        transcript_path = self.get_current_transcript_path()
        if not transcript_path or not transcript_path.exists():
            print(f"{Colors.RED}❌ No active transcript found!{Colors.ENDC}")
            print(f"Make sure you're running 'alt-lecture start' first.")
            sys.exit(1)
        
        print(f"{Colors.GREEN}✓ Monitoring: {transcript_path}{Colors.ENDC}")
        
        # Load slide markers
        self.slides = self.load_slides(transcript_path)
        if self.slides:
            print(f"{Colors.GREEN}✓ Found {len(self.slides)} slide markers{Colors.ENDC}")
        print()
        
        batch_num = 0
        sentence_buffer = []
        line_count = 0
        
        try:
            for line in self.tail_file(transcript_path):
                line_count += 1
                
                # Update current slide based on line number
                slide_num = self.get_current_slide_number(line_count)
                if slide_num != self.current_slide:
                    self.current_slide = slide_num
                    if self.current_slide:
                        print(f"\n{Colors.BOLD}{Colors.CYAN}📊 → Slide {self.current_slide}{Colors.ENDC}\n")
                
                cleaned = self.clean_line(line)
                if not cleaned:
                    continue
                
                # Split into sentences and add to buffer
                sentences = self.split_sentences(cleaned)
                sentence_buffer.extend(sentences)
                
                # Print new content in real-time
                print(f"{Colors.BLUE}▸{Colors.ENDC} {cleaned}")
                
                # When we have enough sentences, summarize
                if len(sentence_buffer) >= self.sentences_per_summary:
                    batch_num += 1
                    summary = self.summarize_batch(sentence_buffer)
                    self.print_summary(summary, batch_num)
                    sentence_buffer = []
                    
        except KeyboardInterrupt:
            print(f"\n\n{Colors.YELLOW}Stopping summarizer...{Colors.ENDC}")
            
            # Summarize any remaining sentences
            if sentence_buffer:
                batch_num += 1
                summary = self.summarize_batch(sentence_buffer)
                self.print_summary(summary, batch_num)
            
            print(f"{Colors.GREEN}✓ Total summaries generated: {batch_num}{Colors.ENDC}")

def main():
    # Check for OpenAI API key
    if not os.getenv('OPENAI_API_KEY'):
        print(f"{Colors.RED}❌ Error: OPENAI_API_KEY environment variable not set{Colors.ENDC}")
        print(f"\nSet it with:")
        print(f"  export OPENAI_API_KEY='your-api-key'")
        sys.exit(1)
    
    # Parse arguments
    sentences_per_summary = 7  # default
    if len(sys.argv) > 1:
        try:
            sentences_per_summary = int(sys.argv[1])
        except ValueError:
            print(f"{Colors.YELLOW}Usage: {sys.argv[0]} [sentences_per_summary]{Colors.ENDC}")
            print(f"Using default: {sentences_per_summary} sentences")
    
    summarizer = RealtimeSummarizer(sentences_per_summary)
    summarizer.run()

if __name__ == '__main__':
    main()
