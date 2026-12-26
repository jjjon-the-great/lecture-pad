const starterLessons = [
  {
    title: 'Fourier series',
    subject: 'Mathematics',
    parts: [
      {
        title: 'Periodic building blocks',
        summary: 'Represent a periodic signal using harmonics.',
        md: String.raw`## Periodic building blocks

A periodic function repeats after a fixed interval. On the interval \([-\pi,\pi]\), sine and cosine waves with integer frequencies repeat every \(2\pi\). A Fourier series combines these harmonics to describe a periodic signal.

:::def Fourier series
For a suitable \(2\pi\)-periodic function, write
\[f(x) \sim \frac{a_0}{2}+\sum_{n=1}^{\infty}(a_n\cos nx+b_n\sin nx).\]
The constant term is the average value; higher values of \(n\) describe faster oscillations.
:::

:::ex A short signal
If \(f(x)=2+3\cos x-\sin 2x\), its average is \(2\). Its first cosine coefficient is \(3\), and its second sine coefficient is \(-1\).
:::

:::check
What are \(a_0\) and \(b_2\) for this signal?
:::hint Answer
\(a_0=4\), because the constant is \(a_0/2\), and \(b_2=-1\).
:::
:::`
      },
      {
        title: 'Finding coefficients',
        summary: 'Use orthogonality to isolate a harmonic.',
        md: String.raw`## Finding coefficients

Different sine and cosine harmonics are orthogonal on \([-\pi,\pi]\): their products integrate to zero when their frequencies differ. Multiplying by one harmonic and integrating isolates its coefficient.

For \(n\geq 1\),
\[a_n=\frac{1}{\pi}\int_{-\pi}^{\pi}f(x)\cos(nx)\,dx,\qquad b_n=\frac{1}{\pi}\int_{-\pi}^{\pi}f(x)\sin(nx)\,dx.\]
Also \(a_0=\frac{1}{\pi}\int_{-\pi}^{\pi}f(x)\,dx\).

:::ex An even function
Take \(f(x)=x^2\) on \([-\pi,\pi]\), extended periodically. It is even, so every \(b_n\) is zero: \(x^2\sin(nx)\) is odd. Its average is \(\frac{1}{2\pi}\int_{-\pi}^{\pi}x^2\,dx=\pi^2/3\), so \(a_0=2\pi^2/3\).
:::

:::check
If a function is odd instead, which coefficients vanish?
:::hint Answer
The constant and all cosine coefficients vanish: an odd function times a cosine is odd, so its integral over the symmetric interval is zero.
:::
:::`
      },
      {
        title: 'Convergence at a jump',
        summary: 'Interpret a Fourier series at discontinuities.',
        md: String.raw`## Convergence at a jump

At a jump, a Fourier series need not equal the value assigned to the function at that single point. For a piecewise smooth periodic function, the series converges to the midpoint of its left and right limits there, and to the function at points of continuity.

:::ex Square wave
Let \(f(x)=1\) for \(0<x<\pi\) and \(f(x)=-1\) for \(-\pi<x<0\), extended periodically. Its Fourier series is
\[\frac{4}{\pi}\left(\sin x+\frac{\sin 3x}{3}+\frac{\sin 5x}{5}+\cdots\right).\]
At \(x=0\), both one-sided limits exist and their midpoint is \(0\). Every sine term is also zero there.
:::

:::check
Suppose instead a piecewise smooth periodic function has left limit \(2\) and right limit \(6\) at a jump. What does its Fourier series converge to at the jump?
:::hint Answer
It converges to \((2+6)/2=4\), regardless of the value assigned to the function at that point.
:::
:::`
      }
    ]
  },
  {
    title: 'Graph theory',
    subject: 'Mathematics',
    parts: [
      {
        title: 'Vertices, edges, and degree',
        summary: 'Model relationships with a simple graph.',
        md: String.raw`## Vertices, edges, and degree

A graph records relationships: vertices represent objects and edges join related pairs. A simple undirected graph has no loops, no repeated edges, and no direction on an edge. The degree of a vertex is the number of edges incident to it.

:::ex A small network
Let the vertices be \(A,B,C,D\), with edges \(AB,AC,BC,CD\). Their degrees are \(2,2,3,1\), respectively. The sum is \(8\), twice the number of edges.
:::

Each edge contributes one to the degree of each endpoint. Thus, in any finite undirected graph,
\[\sum_{v}\deg(v)=2|E|.\]
This is the handshaking lemma.

:::check
Can a graph have exactly three vertices of odd degree?
:::hint Answer
No. The sum of all degrees is even, so the number of odd-degree vertices must be even.
:::
:::`
      },
      {
        title: 'Paths and connectivity',
        summary: 'Trace routes and identify connected components.',
        md: String.raw`## Paths and connectivity

A path is a sequence of distinct vertices in which consecutive vertices share an edge. A graph is connected if every pair of vertices has a path between them. A connected component is a maximal connected part of the graph.

:::ex A route and an isolated vertex
Take vertices \(A,B,C,D,E\) and edges \(AB,BC,CD\). The sequence \(A,B,C,D\) is a path of length \(3\). There are two components: \(\{A,B,C,D\}\) and the isolated vertex \(E\).
:::

A shortest path minimizes the number of edges traversed. In an unweighted graph, breadth-first search finds shortest path lengths by exploring one distance layer at a time.

:::check
If edge \(AE\) is added to the example, how many components remain, and what is the shortest path length from \(E\) to \(D\)?
:::hint Answer
There is one component. The path \(E,A,B,C,D\) has length \(4\), and no shorter route exists in this graph.
:::
:::`
      },
      {
        title: 'Trees',
        summary: 'Relate connectedness, cycles, and edge counts.',
        md: String.raw`## Trees

A tree is a connected undirected graph with no cycles. Between any two vertices of a tree there is exactly one simple path: connectedness gives at least one, while two distinct paths would produce a cycle.

A finite tree with \(n\) vertices has \(n-1\) edges. One way to see this is to remove a leaf and its single edge repeatedly until one vertex remains; each removal reduces both counts by one.

:::ex A branching network
Edges \(AB,BC,BD\) form a tree on four vertices. The unique path from \(A\) to \(D\) is \(A,B,D\). Adding \(AD\) creates the cycle \(A,B,D,A\).
:::

:::check
A connected graph has six vertices and five edges. Must it be a tree?
:::hint Answer
Yes. Every connected graph contains a spanning tree, and a spanning tree on six vertices already uses five edges. There can be no extra edge, so the graph itself is a tree.
:::
:::`
      }
    ]
  },
  {
    title: 'Orbital mechanics',
    subject: 'Physics',
    parts: [
      {
        title: 'Gravity and circular motion',
        summary: 'Find the speed and period of a circular orbit.',
        md: String.raw`## Gravity and circular motion

In the ideal two-body model, a small body orbits a much more massive spherical body. Let \(\mu=GM\) be the central body's gravitational parameter and \(r\) the distance from its center. For a circular orbit, gravity supplies the inward acceleration:
\[\frac{v^2}{r}=\frac{\mu}{r^2},\qquad v=\sqrt{\frac{\mu}{r}},\qquad T=2\pi\sqrt{\frac{r^3}{\mu}}.\]

:::ex A scaled orbit
If \(\mu=1\) in consistent units and \(r=4\), the circular speed is \(1/2\) and the period is \(16\pi\) time units.
:::

:::check
At four times the radius around the same body, how do circular speed and period change?
:::hint Answer
Speed is halved, since it scales as \(r^{-1/2}\). Period becomes eight times as long, since it scales as \(r^{3/2}\).
:::
:::`
      },
      {
        title: 'Energy and elliptical orbits',
        summary: 'Use specific orbital energy to connect position and speed.',
        md: String.raw`## Energy and elliptical orbits

In the ideal two-body model, the specific orbital energy is energy per unit mass:
\[\epsilon=\frac{v^2}{2}-\frac{\mu}{r}.\]
For a bound elliptical orbit with semi-major axis \(a\), \(\epsilon=-\mu/(2a)\). Equating these expressions gives the vis-viva equation:
\[v^2=\mu\left(\frac{2}{r}-\frac{1}{a}\right).\]

:::ex Comparing speeds
For \(\mu=1\), \(a=2\), and \(r=1\), the speed is \(\sqrt{3/2}\). At \(r=3\) on the same ellipse, it is \(\sqrt{1/6}\). The body moves faster when closer to the center.
:::

:::check
A circular orbit has \(a=r\). What does vis-viva give for its speed?
:::hint Answer
It gives \(v^2=\mu/r\), the circular-orbit result.
:::
:::`
      },
      {
        title: 'Escape speed',
        summary: 'Use energy to distinguish escape from a bound orbit.',
        md: String.raw`## Escape speed

In the ideal two-body model, an object can reach arbitrarily large distance if its specific energy is nonnegative. Setting \(\epsilon=0\) gives the minimum speed to escape from radius \(r\):
\[v_{\mathrm{esc}}=\sqrt{\frac{2\mu}{r}}=\sqrt{2}\,v_{\mathrm{circ}}.\]
This ignores atmosphere, other gravitating bodies, and any later thrust. At exactly escape speed, the object approaches zero speed at infinite distance.

:::ex Comparing trajectories
At the same radius, a body moving at circular speed has \(\epsilon=-\mu/(2r)\), so it is bound in this model. At escape speed its specific energy is zero.
:::

:::check
If launch speed at a fixed radius is \(1.5\) times the local circular speed, is the specific energy positive, zero, or negative?
:::hint Answer
Positive. Since \(v^2=2.25\mu/r\), the energy is \((1.125-1)\mu/r=0.125\mu/r\).
:::
:::`
      }
    ]
  }
];
