# Three-Wheel Mecanum Drive Kinematic Calculation

## 1. Configuration

The robot uses three identical **left-handed mecanum wheels**, spaced \(120^\circ\) apart in an inverted-triangle arrangement:

```text
             Front

        M2         M3
           \     /
            \   /
             M1
             Rear
```

Each wheel has rollers at

$$
\delta = 45^\circ
$$

and the wheel orientations are

$$
\alpha_1=0^\circ,\qquad
\alpha_2=120^\circ,\qquad
\alpha_3=240^\circ
$$

Let:

* \(V_x\) = forward velocity
* \(V_y\) = lateral velocity
* \(r\) = wheel radius
* \(\omega_i\) = angular velocity of motor \(i\)

For pure translation, the inverse kinematics reduce to:

$$
\begin{bmatrix}
\omega_1\\
\omega_2\\
\omega_3
\end{bmatrix}
=
\frac{1}{r}
\begin{bmatrix}
-1 & -1\\
1.366 & -0.366\\
-0.366 & 1.366
\end{bmatrix}
\begin{bmatrix}
V_x\\
V_y
\end{bmatrix}
$$

The signs depend on the chosen positive motor-rotation convention; the magnitudes are what matter for motor sizing.

## 2. Cardinal Motion

### Forward

For

$$
V_x=V,\qquad V_y=0
$$

the motor speeds are

$$
\omega_1=-\frac{V}{r}
$$

$$
\omega_2=+\frac{1.366V}{r}
$$

$$
\omega_3=-\frac{0.366V}{r}
$$

Therefore:

$$
\boxed{|\omega_1|:|\omega_2|:|\omega_3|
=1:1.366:0.366}
$$

### Backward

The same speed ratio applies, but all directions are reversed:

$$
\boxed{1:1.366:0.366}
$$

### Left

For

$$
V_x=0,\qquad V_y=V
$$

the speed magnitudes are:

$$
\boxed{1:0.366:1.366}
$$

### Right

The same ratio applies with reversed motor directions:

$$
\boxed{1:0.366:1.366}
$$

## 3. Required Motor-Speed Range

For all four cardinal motions, the three required speed magnitudes are:

$$
0.366\frac{V}{r},
\qquad
1.000\frac{V}{r},
\qquad
1.366\frac{V}{r}
$$

Thus the maximum motor speed is

$$
\boxed{\omega_{\max}=1.366\frac{V}{r}}
$$

and the minimum non-zero motor speed is

$$
\boxed{\omega_{\min}=0.366\frac{V}{r}}
$$

The fastest motor therefore rotates:

$$
\boxed{\frac{1.366}{0.366}\approx3.73}
$$

times faster than the slowest motor during the same movement.

## 4. Conversion to RPM

Using wheel diameter \(D=2r\):

$$
n_0=\frac{60V}{\pi D}
$$

The maximum mecanum motor speed is therefore:

$$
\boxed{
n_{\max}=1.366\frac{60V}{\pi D}
}
$$

### Example

For:

$$
V=0.5\text{ m/s}
$$

and

$$
D=80\text{ mm}
$$

the normal wheel speed is

$$
n_0=119.4\text{ RPM}
$$

and the required motor speeds are approximately:

$$
\boxed{
43.7,\quad119.4,\quad163.1\text{ RPM}
}
$$

Therefore, the stepper motors should be capable of at least **163 RPM** for this example, while maintaining sufficient torque at that speed.

## 5. Conclusion

For the proposed three-wheel mecanum drive, the important sizing equation is:

$$
\boxed{
n_{\max}=1.366\frac{60V}{\pi D}
}
$$

This maximum RPM, rather than the ordinary wheel RPM, should be used when selecting the stepper motors and drivers.
