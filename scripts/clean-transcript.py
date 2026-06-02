#!/usr/bin/env python3
"""
Clean transcript file by removing ANSI codes and duplicate lines
"""

import sys
import re
from pathlib import Path

class Colors:
    GREEN = '\033[92m'
    YELLOW = '\033[93m'
    RED = '\033[91m'
    ENDC = '\033[0m'
    BOLD = '\033[1m'

def clean_transcript(input_path, output_path=None):
    """Clean transcript by removing ANSI codes and keeping only final text"""
    
    with open(input_path, 'r', encoding='utf-8') as f:
        lines = f.readlines()
    
    cleaned_lines = []
    
    for line in lines:
        # Keep metadata lines as-is
        if line.startswith('#'):
            cleaned_lines.append(line)
            continue
        
        # Keep timestamp markers
        if line.startswith('[') and '시' in line and '분' in line:
            # Extract timestamp and clean the rest
            parts = line.split(']', 1)
            if len(parts) == 2:
                timestamp = parts[0] + ']'
                content = parts[1]
                
                # Remove ANSI escape codes
                content = re.sub(r'\x1b\[[0-9;]*[a-zA-Z]', '', content)
                content = re.sub(r'\[2K', '', content)
                
                # Remove excessive whitespace
                content = re.sub(r'\s+', ' ', content)
                content = content.strip()
                
                # Only keep if there's actual content
                if content:
                    cleaned_lines.append(f"{timestamp} {content}\n")
            continue
        
        # Regular lines - just clean them
        cleaned = re.sub(r'\x1b\[[0-9;]*[a-zA-Z]', '', line)
        cleaned = re.sub(r'\[2K', '', cleaned)
        cleaned = re.sub(r'\s+', ' ', cleaned)
        cleaned = cleaned.strip()
        
        if cleaned:
            cleaned_lines.append(cleaned + '\n')
    
    # Write output
    if output_path is None:
        output_path = str(input_path).replace('.txt', '.clean.txt')
    
    with open(output_path, 'w', encoding='utf-8') as f:
        f.writelines(cleaned_lines)
    
    return output_path, len(cleaned_lines)

def main():
    if len(sys.argv) < 2:
        print(f"{Colors.YELLOW}Usage:{Colors.ENDC}")
        print(f"  {sys.argv[0]} <transcript_file> [output_file]")
        print(f"\nExample:")
        print(f"  {sys.argv[0]} ~/.local/share/alt-live-lecture/transcripts/ie331/2026-03-24-4-1.txt")
        print(f"\nIf output_file is not specified, creates .clean.txt version")
        sys.exit(1)
    
    input_file = Path(sys.argv[1])
    output_file = Path(sys.argv[2]) if len(sys.argv) > 2 else None
    
    if not input_file.exists():
        print(f"{Colors.RED}Error: File not found: {input_file}{Colors.ENDC}")
        sys.exit(1)
    
    print(f"{Colors.BOLD}Cleaning transcript...{Colors.ENDC}")
    print(f"Input:  {input_file}")
    
    output_path, line_count = clean_transcript(input_file, output_file)
    
    print(f"Output: {output_path}")
    print(f"{Colors.GREEN}✓ Done! {line_count} lines written{Colors.ENDC}")
    
    # Show file size comparison
    original_size = input_file.stat().st_size
    cleaned_size = Path(output_path).stat().st_size
    reduction = (1 - cleaned_size / original_size) * 100
    
    print(f"\nFile size:")
    print(f"  Original: {original_size:,} bytes")
    print(f"  Cleaned:  {cleaned_size:,} bytes")
    print(f"  Reduced:  {reduction:.1f}%")

if __name__ == '__main__':
    main()
