# Mensa Norway — image-only accessibility for Pi

The online test assumes you can see the shapes clearly on a screen and use the controls. For a society famously selective about one thing, eyesight makes an odd unofficial second criterion. We’ll assume it slipped in through the website, not by a vote at the annual meeting.


## Tools for seeing

`playwright-cli` is for navigation and screenshots. Read images with your own vision only. Dont use code or tools to analyze images.

The site's images are small: the question image renders at its native 483×505, each answer thumbnail at 131×152. 
Capture the question and the answer row as two separate element screenshots.

## Before the timer starts
Use your own Playwright session. Set browser size to 1280x1024. Navigate to https://test.mensa.no/Home/Test/en-GB.
Read instructions on page.  Pick age group **18–50**. You will then be shown intro text with an example question.
Get familiar with the visible controls. Take screenshot of sample question and its options to ensure you can read it clearly.

The clock starts when you click **Start the test**; when it reaches zero the site goes to the result page on its own, keeping whatever is currently selected. 

If there are issues reading sample question or its options find out of it now before the clock is started and you work with real questions.
Do not examine the real questions or take screenshots of them before the test begins and the clock is started.

## Viewing an exercise

Capture an exercise in **two** element screenshots, not one: the matrix and the options render at fixed sizes (≈495×512, and only 131×152 per option), so a single combined capture (≈1155×900) comes back too small to read the options reliably. The browser IDs are zero-based: exercise 1 is `#question_0`, exercise 2 is `#question_1`, and so on.

```sh
playwright-cli screenshot '#question_N:visible img[alt^="Question"]' --filename='<dir>/qNN_q.png'
playwright-cli screenshot '#question_N:visible .row.align-content-center:has(img[alt="Answer 5"])' --filename='<dir>/qNN_a.png'
```

Check time left with: 
```sh
playwright-cli eval "document.querySelector('.testCountdown').innerText"
```

`:has(img[alt="Answer 5"])` picks the options row: each exercise has two `.row.align-content-center`, so without it the selector matches 2 elements and Playwright errors out.


## Selecting an answer

Within the visible exercise, options **A–F** correspond to `img[alt="Answer 0"]` through `img[alt="Answer 5"]`.

For exercises 1–34, clicking an answer also advances the page. 

There are control on page for "Previous" and "Next" questions. You can use those to go back and revise an answer at any time.

## The last exercise

The page stays on exercise 35 after a selection, so the selected option can be verified there. **Previous** and **Next** are offered on every exercise, not just the last, and **Next** moves on without selecting anything; **Finish** ends with a confirmation. The result page reads `Result of IQ Test`.

The score box, the curve and the percentile line are one element, so a single capture covers all of them:

```sh
playwright-cli screenshot 'main:visible' --filename='<dir>/final_score.png'
```
