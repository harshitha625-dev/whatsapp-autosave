/**
 * Matches a filename against a list of subjects based on keywords and names.
 * @param {string} filename 
 * @param {Array} subjects 
 * @returns {Object} { matched: boolean, subject: Object, score: number, keyword: string }
 */
function matchSubject(filename, subjects) {
  const name = filename.toLowerCase();
  let bestMatch = null;
  let highestScore = 0;
  let matchedKeyword = null;

  for (const subject of subjects) {
    let currentScore = 0;
    let foundKeyword = null;

    // 1. Check Keywords (Highest priority)
    if (subject.keywords && Array.isArray(subject.keywords)) {
      for (const keyword of subject.keywords) {
        if (keyword && name.includes(keyword.toLowerCase())) {
          currentScore += 20;
          foundKeyword = keyword;
          // Break inner loop if we found a strong keyword match
          break; 
        }
      }
    }

    // 2. Check Short Name (e.g., MCS, ADE)
    if (subject.short && name.includes(subject.short.toLowerCase())) {
      currentScore += 15;
    }

    // 3. Check Full Name
    if (subject.full && name.includes(subject.full.toLowerCase())) {
      currentScore += 10;
    }

    if (currentScore > highestScore) {
      highestScore = currentScore;
      bestMatch = subject;
      matchedKeyword = foundKeyword;
    }
  }

  return {
    matched: highestScore > 0,
    subject: bestMatch,
    score: highestScore,
    confidence: Math.min(Math.round((highestScore / 20) * 100), 100), // 20 is the max single match score
    keyword: matchedKeyword
  };
}

module.exports = { matchSubject };
