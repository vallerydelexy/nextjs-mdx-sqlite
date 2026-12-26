'use client';
import { useEffect, useState } from 'react';
import { Card } from '@/components/ui/card';

const TableOfContents = ({ content }) => {
  const [headings, setHeadings] = useState([]);

  const cleanHeadingText = (text) => {
    return text
      .toString()
      .replace(/[*_`]/g, "")
      .toLowerCase()
      .replace(/\s+/g, "-") 
      .replace(/[^\w-]/g, "") 
      .replace(/--+/g, "-");
  };

  useEffect(() => {
    const extractHeadings = (mdxContent) => {
      const withoutCode = mdxContent
        .replace(/```[\s\S]*?```/g, '')
        .replace(/`[^`]*`/g, '');
      const headingRegex = /^(#{1,6})\s+(.+)$/gm;
      const matches = [...withoutCode.matchAll(headingRegex)];
      
      return matches.map((match) => {
        const text = match[2];
        // Remove Markdown formatting before generating ID
        const cleanText = text.replace(/[*_`]/g, '');
        const id = cleanHeadingText(cleanText);
          
        return {
          id,
          level: match[1].length,
          text: cleanText, // Use cleaned text for display
        };
      });
    };

    setHeadings(extractHeadings(content));
  }, [content]);

  const scrollToHeading = (id) => {
    const element = document.getElementById(id);
    if (element) {
      const offset = 80;
      const elementPosition = element.getBoundingClientRect().top + window.scrollY;
      const offsetPosition = elementPosition - offset;
  
      window.scrollTo({
        top: offsetPosition,
        behavior: 'smooth',
      });
    }
  };
  

  return (
    <Card className="sticky top-24 max-h-[calc(100vh-7rem)] overflow-y-auto rounded-2xl border-white/50 bg-white/80 p-5 text-stone-700 shadow-[0_20px_60px_-20px_rgba(0,0,0,0.25)] backdrop-blur-2xl backdrop-saturate-150 dark:border-white/10 dark:bg-[#0b1020]/80 dark:text-stone-200">
      <h3 className="mb-4 font-semibold text-stone-900 dark:text-stone-50">
        Table of Contents
      </h3>
      <nav>
        <ul className="space-y-2 text-sm leading-snug">
          {headings.map((heading, index) => (
            <li
              key={`${heading.id}-${index}`}
              className="cursor-pointer transition-colors hover:text-amber-600 dark:hover:text-amber-400"
              style={{ paddingLeft: `${Math.max(0, heading.level - 2) * 0.75}rem` }}
              onClick={() => scrollToHeading(heading.id)}
            >
              {heading.text}
            </li>
          ))}
        </ul>
      </nav>
    </Card>
  );
};

export default TableOfContents;