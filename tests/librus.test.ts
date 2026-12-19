import { describe, expect, it } from 'vitest';
import { HttpRequestOptions, HttpResponseData, SzpontHttpTransport } from '../src/api/http';
import { LibrusAuthClient } from '../src/api/librus/librusAuth';
import {
  LibrusClient,
  parseLibrusXmlMessageList,
  parseSynergiaHomeworkHtml,
} from '../src/api/librus/librusClient';
import {
  getLibrusGradeNumericValue,
  mapLibrusAttendances,
  mapLibrusGrades,
  mapLibrusTimetable,
} from '../src/api/librus/mapper';

describe('Librus (wg szkolny-android) mappery i parsery', () => {
  it('poprawnie wylicza wartości liczbowe ocen Librusa i średnią ważoną', () => {
    expect(getLibrusGradeNumericValue('5+')).toBe(5.5);
    expect(getLibrusGradeNumericValue('3-')).toBe(2.75);
    expect(getLibrusGradeNumericValue('np')).toBeNull();

    const mapped = mapLibrusGrades({
      grades: [
        {
          Id: 1,
          Grade: '5',
          Semester: 1,
          Subject: { Id: 10 },
          Category: { Id: 20 },
          IsConstituent: true,
          AddDate: '2026-10-10 12:00:00',
        },
        {
          Id: 2,
          Grade: '3+',
          Semester: 1,
          Subject: { Id: 10 },
          Category: { Id: 21 },
          IsConstituent: true,
          AddDate: '2026-10-12 10:00:00',
        },
        {
          Id: 3,
          Grade: 'np',
          Semester: 1,
          Subject: { Id: 10 },
          Category: { Id: 20 },
          IsConstituent: true,
        },
        {
          Id: 4,
          Grade: '4',
          Semester: 1,
          Subject: { Id: 10 },
          IsSemester: true,
        },
      ],
      categories: [
        { Id: 20, Name: 'Sprawdzian', CountToTheAverage: true, Weight: 3, Color: { Id: 27 } },
        { Id: 21, Name: 'Kartkówka', CountToTheAverage: true, Weight: 1, Color: { Id: 16 } },
      ],
      comments: [],
      subjects: [{ Id: 10, Name: 'Matematyka' }],
      users: [],
    });

    expect(mapped.grades).toHaveLength(4);
    expect(mapped.grades[2].weight).toBe(0); // 'np' ma wagę 0
    // (5*3 + 3.5*1) / 4 = 18.5 / 4 = 4.625 -> 4.63
    expect(mapped.averages[0].average).toBe('4.63');
    expect(mapped.summaries[0].finalGrade).toBe('4');
  });

  it('poprawnie mapuje zastępstwa, przeniesienia i odwołane lekcje w planie Librus', () => {
    const lessons = mapLibrusTimetable({
      timetable: {
        '2026-11-16': [
          [
            {
              LessonNo: 1,
              HourFrom: '08:00',
              HourTo: '08:45',
              Subject: { Id: 1 },
              Teacher: { Id: 100 },
              Classroom: { Id: 50 },
            },
          ],
          [
            {
              LessonNo: 2,
              HourFrom: '08:55',
              HourTo: '09:40',
              Subject: { Id: 2 },
              IsSubstitutionClass: true,
              OrgDate: '2026-11-16',
              OrgLessonNo: 2,
              OrgSubject: { Id: 1 },
            },
          ],
          [
            {
              LessonNo: 3,
              HourFrom: '09:50',
              HourTo: '10:35',
              Subject: { Id: 1 },
              IsCanceled: true,
            },
          ],
        ],
        '2026-11-17': [[], []],
      },
      subjects: [
        { Id: 1, Name: 'Matematyka' },
        { Id: 2, Name: 'Fizyka' },
      ],
      users: [{ Id: 100, FirstName: 'Anna', LastName: 'Nowak' }],
      classrooms: [{ Id: 50, Name: 'Sala 12', Symbol: '12' }],
    });

    expect(lessons.find((l) => l.lessonNumber === 1)?.status).toBe('normal');
    expect(lessons.find((l) => l.lessonNumber === 2)?.status).toBe('replaced');
    expect(lessons.find((l) => l.lessonNumber === 3)?.status).toBe('canceled');
    expect(lessons.find((l) => l.date === '2026-11-17')?.status).toBe('no_lessons');
  });

  it('poprawnie łączy frekwencję z Lessons i wylicza statystyki obecności', () => {
    const res = mapLibrusAttendances({
      attendances: [
        { Id: 1, Lesson: { Id: 500 }, LessonNo: 1, Date: '2026-11-10', Semester: 1, Type: { Id: 10 } },
        { Id: 2, Lesson: { Id: 500 }, LessonNo: 2, Date: '2026-11-11', Semester: 1, Type: { Id: 11 } },
      ],
      types: [
        { Id: 10, Name: 'Obecność', Short: 'ob', Standard: true },
        { Id: 11, Name: 'Nieobecność', Short: 'nb', Standard: true, StandardType: { Id: 1 } },
      ],
      lessons: [{ Id: 500, Subject: { Id: 7 }, Teacher: { Id: 9 } }],
      subjects: [{ Id: 7, Name: 'Chemia' }],
      users: [{ Id: 9, FirstName: 'Jan', LastName: 'Kowal' }],
    });

    expect(res.records).toHaveLength(2);
    expect(res.records[0].subjectName).toBe('Chemia');
    expect(res.records[0].teacherName).toBe('Jan Kowal');
    expect(res.overallPercent).toBe(50);
    expect(res.monthStats[0].absences).toBe(1);
  });

  it('parsuje XML listy wiadomości Librus oraz HTML zadań domowych Synergii', () => {
    const xml = `
      <response><GetList><status>ok</status><data>
        <ArrayItem>
          <messageId>4210</messageId>
          <topic>Wycieczka klasowa</topic>
          <sendDate>2026-11-20 14:15:00</sendDate>
          <readDate></readDate>
          <senderFirstName>Maria</senderFirstName>
          <senderLastName>Wiśniewska</senderLastName>
          <isAnyFileAttached>1</isAnyFileAttached>
        </ArrayItem>
      </data></GetList></response>
    `;
    const msgs = parseLibrusXmlMessageList(xml, 'received');
    expect(msgs).toHaveLength(1);
    expect(msgs[0].id).toBe('4210');
    expect(msgs[0].isUnread).toBe(true);
    expect(msgs[0].hasAttachments).toBe(true);
    expect(msgs[0].correspondent).toBe('Maria Wiśniewska');

    const hwHtml = `
      <table class="myHomeworkTable">
        <tbody>
          <tr>
            <td>Matematyka</td>
            <td>Adam Nowak</td>
            <td>Zadania str. 45</td>
            <td>-</td>
            <td>2026-11-18</td>
            <td>-</td>
            <td>2026-11-25</td>
            <td>-</td>
            <td>-</td>
            <td><input type="button" onclick="otworz('/moje_zadania/podglad/9988')" /></td>
          </tr>
        </tbody>
      </table>
    `;
    const hw = parseSynergiaHomeworkHtml(hwHtml);
    expect(hw).toHaveLength(1);
    expect(hw[0].id).toBe('9988');
    expect(hw[0].subjectName).toBe('Matematyka');
    expect(hw[0].deadline).toBe('2026-11-25');
  });

  it('loguje trybem Synergii przez portalRodzina + client_id=46 i odpytuje gateway/api/2.0 bez grant_type=password', async () => {
    const calls: HttpRequestOptions[] = [];

    class MockTransport extends SzpontHttpTransport {
      async clearCookies(): Promise<void> {
        // noop
      }
      async request(opts: HttpRequestOptions): Promise<HttpResponseData> {
        calls.push(opts);
        if (opts.url.includes('/loguj/portalRodzina?v=')) {
          return {
            status: 200,
            headers: {},
            body: '<form id="AuthorizationForm"></form>',
            finalUrl: 'https://api.librus.pl/OAuth/Authorization?client_id=46',
          };
        }
        if (opts.url.includes('/OAuth/Captcha')) {
          return {
            status: 200,
            headers: {},
            body: JSON.stringify({ is_needed: false, reCaptchaCode: '' }),
            finalUrl: opts.url,
          };
        }
        if (opts.url.endsWith('/OAuth/Authorization?client_id=46') && opts.method === 'POST') {
          return {
            status: 200,
            headers: {},
            body: JSON.stringify({ status: 'ok', goTo: '/OAuth/Authorization/2FA?client_id=46' }),
            finalUrl: opts.url,
          };
        }
        if (opts.url.includes('/OAuth/Authorization/2FA?client_id=46')) {
          return {
            status: 200,
            headers: {},
            body: 'window.parent.postMessage({"command":"open_synergia_window","commandPayload":{"url":"https:\\/\\/synergia.librus.pl\\/rodzic\\/index"}})',
            finalUrl: 'https://synergia.librus.pl/loguj/portalRodzina?code=abc&state=xyz',
            cookies: [{ name: 'DZIENNIKSID', value: 'sid-123', domain: 'synergia.librus.pl', path: '/' }],
          };
        }
        if (opts.url.endsWith('/uczen/index')) {
          return { status: 403, headers: {}, body: '', finalUrl: opts.url };
        }
        if (opts.url.endsWith('/rodzic/index')) {
          return {
            status: 200,
            headers: {},
            body: '<a href="/wyloguj">wyloguj</a>',
            finalUrl: opts.url,
            cookies: [{ name: 'DZIENNIKSID', value: 'sid-123', domain: 'synergia.librus.pl', path: '/' }],
          };
        }
        if (opts.url.endsWith('/refreshToken')) {
          return { status: 200, headers: {}, body: '', finalUrl: opts.url };
        }
        if (opts.url.endsWith('/gateway/api/2.0/Me')) {
          return {
            status: 200,
            headers: {},
            body: JSON.stringify({
              Me: {
                Account: { Id: 100, UserId: 200, FirstName: 'Jan', LastName: 'Kowalski', Login: '1234567u' },
                Refresh: 900,
                User: { FirstName: 'Uczeń', LastName: 'Kowalski' },
              },
            }),
            finalUrl: opts.url,
          };
        }
        return { status: 404, headers: {}, body: '{}', finalUrl: opts.url };
      }
    }

    const transport = new MockTransport('test-syn');
    const auth = new LibrusAuthClient('test-syn', transport);
    const tok = await auth.loginSynergiaDirect('1234567u', 'haslo');

    expect(tok.synergiaSessionId).toBe('sid-123');
    expect(tok.synergiaPanelUrl).toBe('https://synergia.librus.pl/rodzic/index');
    expect(calls.some((c) => c.url.includes('/OAuth/Token') || (c.body || '').includes('grant_type=password'))).toBe(false);

    const client = new LibrusClient(
      {
        kind: 'librus',
        loginMode: 'synergia',
        sessionKey: 'test-syn',
        synergiaLogin: '1234567u',
        synergiaPassword: 'haslo',
        ...tok,
      },
      'test-syn',
      transport,
    );
    const me = await client.getMe();
    expect(me.Account.Login).toBe('1234567u');
    const meCall = calls.find((c) => c.url.endsWith('/gateway/api/2.0/Me'));
    expect(meCall).toBeDefined();
    expect(meCall?.headers?.Authorization).toBeUndefined();
  });
});
