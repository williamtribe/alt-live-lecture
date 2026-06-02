#!/usr/bin/env python3
"""
Extract transcript content by slide number
Useful for reviewing or summarizing specific slides
"""

import os
import sys
import json
from pathlib import Path

class Colors:
    HEADER = '\033[95m'
    BLUE = '\033[94m'
    CYAN = '\033[96m'
    GREEN = '\033[92m'
    YELLOW = '\033[93m'
    RED = '\033[91m'
    ENDC = '\033[0m'
    BOLD = '\033[1m'

def get_current_transcript():
    """Get the current transcript path"""
    base_path = Path.home() / '.local/share/alt-live-lecture'
    current_file = base_path / 'current.txt'
    
    if current_file.exists():
        return current_file.resolve()
    
    return None

def load_slides(transcript_path):
    """Load slide markers"""
    slides_file = transcript_path.with_suffix('.slides.json')
    if not slides_file.exists():
        return None
    
    with open(slides_file, 'r', encoding='utf-8') as f:
        return json.load(f)

def extract_slide_content(transcript_path, slide_num):
    """Extract content for a specific slide"""
    data = load_slides(transcript_path)
    if not data:
        print(f"{Colors.RED}No slide markers found for this transcript{Colors.ENDC}")
        return None
    
    slides = data.get('slides', [])
    if not slides:
        return None
    
    # Find the slide
    slide_marker = None
    next_slide_marker = None
    
    for i, slide in enumerate(slides):
        if slide['slide'] == slide_num:
            slide_marker = slide
            if i + 1 < len(slides):
                next_slide_marker = slides[i + 1]
            break
    
    if not slide_marker:
        print(f"{Colors.RED}Slide {slide_num} not found{Colors.ENDC}")
        return None
    
    # Read the transcript
    with open(transcript_path, 'r', encoding='utf-8') as f:
        lines = f.readlines()
    
    # Extract lines for this slide
    start_line = slide_marker['line']
    end_line = next_slide_marker['line'] if next_slide_marker else len(lines)
    
    slide_lines = lines[start_line:end_line]
    
    # Filter out metadata and clean
    content_lines = []
    for line in slide_lines:
        line = line.strip()
        if line and not line.startswith('#') and not line.startswith('['):
            content_lines.append(line)
    
    return {
        'slide': slide_num,
        'timestamp': slide_marker['timestamp'],
        'lines': content_lines,
        'line_range': (start_line, end_line)
    }

def list_slides(transcript_path):
    """List all slides in the transcript"""
    data = load_slides(transcript_path)
    if not data:
        print(f"{Colors.YELLOW}No slide markers found{Colors.ENDC}")
        return
    
    slides = data.get('slides', [])
    print(f"\n{Colors.BOLD}Available slides:{Colors.ENDC}")
    print(f"Course: {data.get('course')}, Lecture: {data.get('lecture')}\n")
    
    for slide in slides:
        print(f"  {Colors.GREEN}Slide {slide['slide']}{Colors.ENDC} - Line {slide['line']} - {slide['timestamp']}")
    print()

def main():
    if len(sys.argv) < 2:
        print(f"{Colors.YELLOW}Usage:{Colors.ENDC}")
        print(f"  {sys.argv[0]} list              - List all slides")
        print(f"  {sys.argv[0]} <slide_number>     - Extract content for specific slide")
        print(f"  {sys.argv[0]} <slide> [file]     - Extract from specific transcript file")
        sys.exit(1)
    
    command = sys.argv[1]
    
    # Get transcript path
    if len(sys.argv) > 2 and command != 'list':
        transcript_path = Path(sys.argv[2])
    else:
        transcript_path = get_current_transcript()
    
    if not transcript_path or not transcript_path.exists():
        print(f"{Colors.RED}No transcript found{Colors.ENDC}")
        sys.exit(1)
    
    # List slides
    if command == 'list':
        list_slides(transcript_path)
        return
    
    # Extract slide
    try:
        slide_num = int(command)
    except ValueError:
        print(f"{Colors.RED}Invalid slide number: {command}{Colors.ENDC}")
        sys.exit(1)
    
    result = extract_slide_content(transcript_path, slide_num)
    
    if result:
        print(f"\n{Colors.BOLD}{Colors.HEADER}Slide {result['slide']}{Colors.ENDC}")
        print(f"{Colors.CYAN}Timestamp: {result['timestamp']}{Colors.ENDC}")
        print(f"{Colors.CYAN}Lines: {result['line_range'][0]}-{result['line_range'][1]}{Colors.ENDC}\n")
        print(f"{Colors.BOLD}Content:{Colors.ENDC}")
        print("─" * 80)
        for line in result['lines']:
            print(line)
        print("─" * 80)
        print(f"\n{Colors.GREEN}✓ Total lines: {len(result['lines'])}{Colors.ENDC}\n")

if __name__ == '__main__':
    main()
